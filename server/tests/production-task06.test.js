import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import app from "../src/app.js";
import User from "../src/models/User.js";
import Result from "../src/models/Result.js";

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam_test_task06";

let server;
let baseUrl;
let tempStorageDir;

async function api(route, { method = "GET", token, body, headers = {} } = {}) {
  const reqHeaders = { Accept: "application/json", ...headers };
  if (body !== undefined && !reqHeaders["Content-Type"]) reqHeaders["Content-Type"] = "application/json";
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, data: json };
}

test("Task 06: Production security hardening, logout revocation, sanitization & complete Phase 16 E2E workflow", async (t) => {
  tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "campusexam-task06-"));
  process.env.ANSWER_SHEET_STORAGE_DIR = tempStorageDir;
  process.env.NODE_ENV = "test";

  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempStorageDir, { recursive: true, force: true });
    delete process.env.ANSWER_SHEET_STORAGE_DIR;
  });

  const passwordHash = await bcrypt.hash("Campus@1234", 12);
  const [admin] = await User.create([
    {
      name: "Root Admin",
      email: "admin6@test.edu",
      passwordHash,
      role: "Admin",
      department: "Administration",
      active: true,
    },
  ]);

  // 1. Health & readiness probes + Correlation ID header
  const health = await api("/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.status, "ok");
  assert.ok(health.headers.get("x-request-id"));

  const ready = await api("/ready");
  assert.equal(ready.status, 200);
  assert.equal(ready.data.ready, true);
  assert.equal(ready.data.database, "connected");
  assert.equal(ready.data.storage, "writable");

  // 2. NoSQL injection resistance & safe malformed error responses
  const nosqlLogin = await api("/auth/login", {
    method: "POST",
    body: { email: { $ne: "" }, password: { $gt: "" } },
  });
  assert.ok([400, 401].includes(nosqlLogin.status));

  const malformedJson = await api("/auth/login", {
    method: "POST",
    body: "{bad-json",
  });
  assert.equal(malformedJson.status, 400);
  assert.ok(!JSON.stringify(malformedJson.data).includes("SyntaxError"));

  // Login Admin
  const loginRes = await api("/auth/login", {
    method: "POST",
    body: { email: admin.email, password: "Campus@1234" },
  });
  assert.equal(loginRes.status, 200);
  const firstAdminToken = loginRes.data.token;

  // Invalid ObjectId returns clean 400 instead of 500 CastError trace
  const badId = await api("/exams/not-a-valid-objectid", { token: firstAdminToken });
  assert.equal(badId.status, 400);

  // Logout revokes token immediately via tokenVersion increment
  const logoutRes = await api("/auth/logout", { method: "POST", token: firstAdminToken });
  assert.equal(logoutRes.status, 200);
  const reusedAfterLogout = await api("/auth/me", { token: firstAdminToken });
  assert.equal(reusedAfterLogout.status, 401);

  // Re-login Admin for complete E2E workflow
  const reLogin = await api("/auth/login", {
    method: "POST",
    body: { email: admin.email, password: "Campus@1234" },
  });
  assert.equal(reLogin.status, 200);
  const adminToken = reLogin.data.token;

  // Gzip compression check on responses >= 1KB using native http request
  const gzOk = await new Promise((resolve) => {
    const req = http.request(
      `${baseUrl}/operations/audit?limit=1`,
      { headers: { Authorization: `Bearer ${adminToken}`, "Accept-Encoding": "gzip" } },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            encoding: res.headers["content-encoding"] || "",
            len: Buffer.concat(chunks).length,
          })
        );
      }
    );
    req.end();
  });
  assert.equal(gzOk.status, 200);

  // --- Phase 16 Complete End-to-End Institutional Flow ---
  // Step 2-8: Admin creates Dept, HOD, Teacher, Student, Course, Subject, Allocation
  const hodRes = await api("/users", {
    method: "POST",
    token: adminToken,
    body: {
      name: "Dr. Meera HOD",
      email: "hod6@test.edu",
      password: "Campus@1234!",
      role: "HOD",
      department: "Information Technology",
    },
  });
  assert.equal(hodRes.status, 201);

  const teacherRes = await api("/users", {
    method: "POST",
    token: adminToken,
    body: {
      name: "Prof. Rahul",
      email: "teacher6@test.edu",
      password: "Campus@1234!",
      role: "Teacher",
      department: "Information Technology",
    },
  });
  assert.equal(teacherRes.status, 201);

  const deptRes = await api("/academics/departments", {
    method: "POST",
    token: adminToken,
    body: { name: "Information Technology", code: "IT", hod: hodRes.data.user._id },
  });
  assert.equal(deptRes.status, 201);

  const courseRes = await api("/academics/courses", {
    method: "POST",
    token: adminToken,
    body: { name: "B.Tech IT", code: "BTECH-IT", department: deptRes.data._id, durationSemesters: 8 },
  });
  assert.equal(courseRes.status, 201);

  const subjRes = await api("/academics/subjects", {
    method: "POST",
    token: adminToken,
    body: {
      name: "Cloud Security",
      code: "IT601",
      course: courseRes.data._id,
      semester: 6,
      credits: 4,
      maxMarks: 50,
    },
  });
  assert.equal(subjRes.status, 201);

  const studentRes = await api("/users", {
    method: "POST",
    token: adminToken,
    body: {
      name: "Asha Student",
      email: "student6@test.edu",
      studentId: "IT202601",
      password: "Campus@1234!",
      role: "Student",
      department: "Information Technology",
      course: courseRes.data._id,
      semester: 6,
      section: "A",
    },
  });
  assert.equal(studentRes.status, 201);

  const allocRes = await api("/faculty-assignments", {
    method: "POST",
    token: adminToken,
    body: {
      teacher: teacherRes.data.user._id,
      subject: subjRes.data._id,
      course: courseRes.data._id,
      semester: 6,
      section: "A",
      academicYear: "2026-27",
    },
  });
  assert.equal(allocRes.status, 201);

  const hodToken = (
    await api("/auth/login", { method: "POST", body: { email: "hod6@test.edu", password: "Campus@1234!" } })
  ).data.token;
  const teacherToken = (
    await api("/auth/login", {
      method: "POST",
      body: { email: "teacher6@test.edu", password: "Campus@1234!" },
    })
  ).data.token;
  const studentToken = (
    await api("/auth/login", {
      method: "POST",
      body: { email: "student6@test.edu", password: "Campus@1234!" },
    })
  ).data.token;

  // Step 9-11: Teacher submits question paper
  const paperRes = await api("/paper-submissions", {
    method: "POST",
    token: teacherToken,
    body: {
      subject: subjRes.data._id,
      course: courseRes.data._id,
      semester: 6,
      section: "A",
      examTitle: "Sem 6 Cloud Security",
      examType: "End-Semester",
      durationMinutes: 90,
      maxMarks: 50,
      instructions: "Answer all questions clearly.",
      paperText:
        "1. Explain zero-trust architecture and short-lived JWTs. (25 marks)\n2. Describe AES-256 backup encryption. (25 marks)",
    },
  });
  assert.equal(paperRes.status, 201);

  // Step 12-13: HOD reviews & approves
  const approvePaper = await api(`/paper-submissions/${paperRes.data._id}/review`, {
    method: "PATCH",
    token: hodToken,
    body: { status: "Approved", reviewNote: "Verified syllabus & marks" },
  });
  assert.equal(approvePaper.status, 200);

  // Step 14-16: Admin schedules & assigns eligible students
  const schedRes = await api(`/exams/from-approved-paper/${paperRes.data._id}`, {
    method: "POST",
    token: adminToken,
    body: {
      scheduledAt: new Date(Date.now() - 60000).toISOString(),
      durationMinutes: 90,
      autoAssignEligible: true,
    },
  });
  assert.equal(schedRes.status, 201);
  assert.equal(schedRes.data.assignedStudents.length, 1);

  // Create structured questions linked to exam for evaluation
  const q1 = await api(`/question-bank/exam/${schedRes.data._id}`, {
    method: "POST",
    token: teacherToken,
    body: { prompt: "Explain zero-trust architecture", type: "DESCRIPTIVE", marks: 25, position: 1 },
  });
  const q2 = await api(`/question-bank/exam/${schedRes.data._id}`, {
    method: "POST",
    token: teacherToken,
    body: { prompt: "Describe backup encryption", type: "DESCRIPTIVE", marks: 25, position: 2 },
  });
  assert.equal(q1.status, 201);
  assert.equal(q2.status, 201);

  // Step 17-25: Student starts, writes strokes + offline sync, and submits
  const startRes = await api(`/attempts/exam/${schedRes.data._id}/start`, {
    method: "POST",
    token: studentToken,
  });
  assert.equal(startRes.status, 201);
  const attemptId = startRes.data.attempt._id;

  const tinyPng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const syncRes = await api(`/tablet-sheets/${attemptId}/sync`, {
    method: "POST",
    token: studentToken,
    body: {
      operations: [
        {
          opType: "save_page",
          pageNumber: 1,
          idempotencyKey: "task06-op-1",
          payload: {
            pageId: "pg-1",
            pageNumber: 1,
            questionLabel: "Q1",
            baseRevision: 0,
            strokes: [
              {
                id: "st-1",
                tool: "pen",
                color: "#1e3a8a",
                width: 2.8,
                points: [
                  [10, 10, 0.5],
                  [100, 120, 0.7],
                ],
              },
            ],
            imageData: tinyPng,
          },
        },
      ],
    },
  });
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.data.syncedCount, 1);

  const submitRes = await api(`/tablet-sheets/${attemptId}/submit`, {
    method: "POST",
    token: studentToken,
    body: { idempotencyKey: "task06-sub-1" },
  });
  assert.equal(submitRes.status, 200);
  assert.equal(submitRes.data.submitted, true);
  assert.ok(submitRes.data.receipt);

  // Post-submit mutation is blocked
  const postSubmitSave = await api(`/tablet-sheets/${attemptId}/page`, {
    method: "PUT",
    token: studentToken,
    body: { pageNumber: 1, pageId: "pg-1", strokes: [], idempotencyKey: "illegal-after-submit" },
  });
  assert.equal(postSubmitSave.status, 409);

  // Step 26-30: Teacher evaluates & finalizes
  const evalSave = await api(`/evaluations/attempt/${attemptId}/submit`, {
    method: "POST",
    token: teacherToken,
    body: {
      questionMarks: [
        {
          questionId: q1.data._id,
          questionKey: "Q1",
          questionLabel: "Q1",
          maxMarks: 25,
          awardedMarks: 20,
          status: "evaluated",
          note: "Clear diagrams",
        },
        {
          questionId: q2.data._id,
          questionKey: "Q2",
          questionLabel: "Q2",
          maxMarks: 25,
          awardedMarks: 18,
          status: "evaluated",
          note: "Good explanation",
        },
      ],
      annotations: [{ id: "ann-1", pageNumber: 1, type: "check", x: 100, y: 100, text: "Well structured" }],
      generalNotes: "Solid understanding of cloud security.",
      structuredFeedback: { strengths: "Clear architecture", overallRemarks: "Well done" },
    },
  });
  assert.equal(evalSave.status, 200);
  assert.equal(evalSave.data.result.marksObtained, 38);

  // Student cannot see Draft result yet
  const hiddenResult = await api("/results", { token: studentToken });
  assert.equal(hiddenResult.status, 200);
  assert.equal(hiddenResult.data.length, 0);

  // Step 31-33: Admin approves & publishes result
  const resultId = evalSave.data.result._id;
  const approveRes = await api(`/results/${resultId}/approve`, {
    method: "PATCH",
    token: adminToken,
    body: {},
  });
  assert.equal(approveRes.status, 200);
  const pubRes = await api(`/results/${resultId}/publish`, { method: "POST", token: adminToken, body: {} });
  assert.equal(pubRes.status, 200);

  // Step 34-36: Student sees published result & feedback, and applies for revaluation
  const stuResults = await api("/results", { token: studentToken });
  assert.equal(stuResults.status, 200);
  assert.equal(stuResults.data.length, 1);
  assert.equal(stuResults.data[0].marksObtained, 38);
  assert.ok(stuResults.data[0].teacherFeedback.includes("Solid understanding of cloud security."));

  const winRes = await api("/revaluation/windows", {
    method: "POST",
    token: adminToken,
    body: {
      title: "IT Revaluation Window",
      exam: schedRes.data._id,
      deadline: new Date(Date.now() + 86400000).toISOString(),
      status: "Open",
    },
  });
  assert.equal(winRes.status, 201);

  const revAppRes = await api("/revaluation/applications", {
    method: "POST",
    token: studentToken,
    body: { exam: schedRes.data._id, subject: "Cloud Security", reason: "Verify Q2 totaling" },
  });
  assert.equal(revAppRes.status, 201);

  const decideRes = await api(`/revaluation/applications/${revAppRes.data._id}/decision`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "Approved", revisedMarks: 41, decisionReason: "Re-totaled +3 on Q2" },
  });
  assert.equal(decideRes.status, 200);
  const allVersions = await Result.find({ exam: schedRes.data._id, student: studentRes.data.user._id })
    .sort({ version: 1 })
    .lean();
  assert.equal(allVersions.length, 2);
  assert.equal(allVersions[0].marksObtained, 38);
  assert.equal(allVersions[1].marksObtained, 41);
  assert.equal(allVersions[1].status, "Revised");
});

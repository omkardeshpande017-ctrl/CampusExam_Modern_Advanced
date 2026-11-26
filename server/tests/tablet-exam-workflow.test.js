import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import app from "../src/app.js";
import User from "../src/models/User.js";
import Department from "../src/models/Department.js";
import Course from "../src/models/Course.js";
import Subject from "../src/models/Subject.js";
import FacultyAssignment from "../src/models/FacultyAssignment.js";
import ExamPaperSubmission from "../src/models/ExamPaperSubmission.js";
import Exam from "../src/models/Exam.js";
import ExamAttempt from "../src/models/ExamAttempt.js";
import TabletAnswerSheet from "../src/models/TabletAnswerSheet.js";
import Result from "../src/models/Result.js";

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam_test_tablet";
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const sampleStrokes = (tag = "a") => [
  {
    id: `stroke-${tag}-1`,
    tool: "pen",
    color: "#1e3a8a",
    width: 2.8,
    alpha: 1,
    points: [
      [110, 140, 0.5],
      [150, 165, 0.7],
      [210, 180, 0.6],
    ],
  },
];

let server;
let baseUrl;
let tempStorageDir;
let adminToken;
let teacher1Token;
let teacher2Token;
let student1Token;
let student2Token;
let examId;
let attemptId;

async function api(route, { method = "GET", token, body } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) {
    return { status: res.status, contentType: ct, buffer: Buffer.from(await res.arrayBuffer()) };
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, data: json };
}

test("Task 02: Persistence, vector strokes, versioning, offline sync, concurrency, recovery & security", async (t) => {
  tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "campusexam-sheets-"));
  process.env.ANSWER_SHEET_STORAGE_DIR = tempStorageDir;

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

  const passwordHash = await bcrypt.hash("Campus@1234", 10);
  const [admin, hod, teacher1, teacher2, student1] = await User.create([
    {
      name: "Test Admin",
      email: "admin@test.edu",
      passwordHash,
      role: "Admin",
      department: "CSE",
      active: true,
    },
    { name: "Test HOD", email: "hod@test.edu", passwordHash, role: "HOD", department: "CSE", active: true },
    {
      name: "Assigned Teacher",
      email: "t1@test.edu",
      passwordHash,
      role: "Teacher",
      department: "CSE",
      active: true,
    },
    {
      name: "Other Teacher",
      email: "t2@test.edu",
      passwordHash,
      role: "Teacher",
      department: "CSE",
      active: true,
    },
    {
      name: "Student One",
      email: "s1@test.edu",
      passwordHash,
      role: "Student",
      department: "CSE",
      active: true,
    },
    {
      name: "Student Two",
      email: "s2@test.edu",
      passwordHash,
      role: "Student",
      department: "CSE",
      active: true,
    },
  ]);

  const dept = await Department.create({ name: "Computer Science", code: "CSE", hod: hod._id, active: true });
  const course = await Course.create({
    name: "B.E. CSE",
    code: "BE-CSE",
    department: dept._id,
    durationSemesters: 8,
    active: true,
  });
  const subject = await Subject.create({
    name: "DBMS",
    code: "CS501",
    course: course._id,
    semester: 5,
    credits: 4,
    maxMarks: 50,
    passMarks: 20,
    active: true,
  });
  await FacultyAssignment.create({
    teacher: teacher1._id,
    subject: subject._id,
    course: course._id,
    semester: 5,
    section: "A",
    academicYear: "2026-27",
    assignedBy: admin._id,
    active: true,
  });

  const paper = await ExamPaperSubmission.create({
    teacher: teacher1._id,
    subject: subject._id,
    course: course._id,
    semester: 5,
    section: "A",
    examTitle: "DBMS Mid-Sem",
    examType: "Mid-Semester",
    durationMinutes: 90,
    maxMarks: 50,
    instructions: "Answer all questions neatly.",
    paperText:
      "PART A\n1. Explain ACID properties. (10 marks)\n2. Normalize the relation to 3NF. (15 marks)\nPART B\n3. Design a B+ Tree index. (25 marks)",
    status: "Approved",
    reviewer: hod._id,
  });

  const login = async (email) => {
    const res = await api("/auth/login", { method: "POST", body: { email, password: "Campus@1234" } });
    assert.equal(res.status, 200);
    return res.data.token;
  };
  [adminToken, teacher1Token, teacher2Token, student1Token, student2Token] = await Promise.all([
    login("admin@test.edu"),
    login("t1@test.edu"),
    login("t2@test.edu"),
    login("s1@test.edu"),
    login("s2@test.edu"),
  ]);

  await t.test("1. Admin schedules exam & Student starts/resumes attempt", async () => {
    const startAt = new Date(Date.now() - 5 * 60000).toISOString();
    const res = await api(`/exams/from-approved-paper/${paper._id}`, {
      method: "POST",
      token: adminToken,
      body: { scheduledAt: startAt },
    });
    assert.equal(res.status, 201);
    examId = res.data._id;

    const start1 = await api(`/attempts/exam/${examId}/start`, { method: "POST", token: student1Token });
    assert.equal(start1.status, 201);
    attemptId = start1.data.attempt._id;

    const start2 = await api(`/attempts/exam/${examId}/start`, { method: "POST", token: student1Token });
    assert.equal(start2.status, 200);
    assert.equal(start2.data.resumed, true);
    assert.equal(start2.data.attempt._id, attemptId);
  });

  await t.test(
    "2. Vector strokes & externalized disk snapshots persist without base64 bloat in MongoDB",
    async () => {
      const saveRes = await api(`/tablet-sheets/${attemptId}/page`, {
        method: "PUT",
        token: student1Token,
        body: {
          pageId: "pg-uuid-1",
          pageNumber: 1,
          questionLabel: "Q1",
          strokes: sampleStrokes("p1"),
          imageData: TINY_PNG,
          hasInk: true,
          contentHash: "hash-p1-r1",
          baseRevision: 0,
          idempotencyKey: "idemp-p1-r1",
          dimensions: { width: 900, height: 1240 },
        },
      });
      assert.equal(saveRes.status, 200);
      assert.equal(saveRes.data.revision, 1);
      assert.equal(saveRes.data.sheetRevision, 1);
      assert.ok(saveRes.data.snapshotUrl.includes("/pages/1/image"));

      // Inspect raw MongoDB doc: verify strokes saved & NO base64 imageData stored inside MongoDB
      const rawDoc = await TabletAnswerSheet.findOne({ attempt: attemptId }).lean();
      assert.equal(rawDoc.pages.length, 1);
      assert.equal(rawDoc.pages[0].strokes.length, 1);
      assert.equal(rawDoc.pages[0].imageData, undefined);
      assert.ok(rawDoc.pages[0].snapshotPath);

      // Verify snapshot file exists on disk and streams via authenticated API
      const imgRes = await api(`/tablet-sheets/${attemptId}/pages/1/image`, { token: student1Token });
      assert.equal(imgRes.status, 200);
      assert.equal(imgRes.contentType, "image/png");
      assert.ok(imgRes.buffer.length > 10);
    }
  );

  await t.test("3. Idempotent duplicate save & optimistic revision conflict detection", async () => {
    // Duplicate idempotency key returns deduplicated: true without bumping revision
    const dup = await api(`/tablet-sheets/${attemptId}/page`, {
      method: "PUT",
      token: student1Token,
      body: {
        pageId: "pg-uuid-1",
        pageNumber: 1,
        questionLabel: "Q1",
        strokes: sampleStrokes("p1"),
        hasInk: true,
        contentHash: "hash-p1-r1",
        baseRevision: 0,
        idempotencyKey: "idemp-p1-r1",
      },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.data.deduplicated, true);
    assert.equal(dup.data.revision, 1);

    // Advance page 1 to revision 2
    const rev2 = await api(`/tablet-sheets/${attemptId}/page`, {
      method: "PUT",
      token: student1Token,
      body: {
        pageId: "pg-uuid-1",
        pageNumber: 1,
        questionLabel: "Q1",
        strokes: [...sampleStrokes("p1"), ...sampleStrokes("p1b")],
        hasInk: true,
        contentHash: "hash-p1-r2",
        baseRevision: 1,
        idempotencyKey: "idemp-p1-r2",
      },
    });
    assert.equal(rev2.status, 200);
    assert.equal(rev2.data.revision, 2);

    // Stale save claiming baseRevision: 1 with different contentHash MUST be rejected with 409 REVISION_CONFLICT
    const stale = await api(`/tablet-sheets/${attemptId}/page`, {
      method: "PUT",
      token: student1Token,
      body: {
        pageId: "pg-uuid-1",
        pageNumber: 1,
        questionLabel: "Q1",
        strokes: sampleStrokes("stale"),
        hasInk: true,
        contentHash: "hash-p1-stale",
        baseRevision: 1,
        idempotencyKey: "idemp-p1-stale",
      },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.data.code, "REVISION_CONFLICT");
    assert.equal(stale.data.serverRevision, 2);

    // Verify newer revision 2 was NOT overwritten
    const check = await api(`/tablet-sheets/${attemptId}`, { token: student1Token });
    assert.equal(check.data.pages[0].revision, 2);
    assert.equal(check.data.pages[0].strokes.length, 2);
  });

  await t.test("4. Concurrent simultaneous page saves & batch offline queue sync", async () => {
    // Concurrent saves for page 2 and page 3
    const [p2, p3] = await Promise.all([
      api(`/tablet-sheets/${attemptId}/page`, {
        method: "PUT",
        token: student1Token,
        body: {
          pageId: "pg-uuid-2",
          pageNumber: 2,
          questionLabel: "Q2",
          strokes: sampleStrokes("p2"),
          hasInk: true,
          contentHash: "hash-p2-r1",
          baseRevision: 0,
          idempotencyKey: "idemp-p2-r1",
        },
      }),
      api(`/tablet-sheets/${attemptId}/page`, {
        method: "PUT",
        token: student1Token,
        body: {
          pageId: "pg-uuid-3",
          pageNumber: 3,
          questionLabel: "Q3",
          strokes: sampleStrokes("p3"),
          hasInk: true,
          contentHash: "hash-p3-r1",
          baseRevision: 0,
          idempotencyKey: "idemp-p3-r1",
        },
      }),
    ]);
    assert.equal(p2.status, 200);
    assert.equal(p3.status, 200);

    // Offline reconnect batch sync with save_page + save_meta + delete_page
    const syncRes = await api(`/tablet-sheets/${attemptId}/sync`, {
      method: "POST",
      token: student1Token,
      body: {
        operations: [
          {
            id: 101,
            opType: "save_page",
            idempotencyKey: "sync-op-1",
            payload: {
              pageId: "pg-uuid-2",
              pageNumber: 2,
              questionLabel: "Q2",
              strokes: [...sampleStrokes("p2"), ...sampleStrokes("p2b")],
              hasInk: true,
              contentHash: "hash-p2-r2",
              baseRevision: 1,
            },
          },
          {
            id: 102,
            opType: "save_meta",
            payload: {
              questionStates: [
                {
                  questionKey: "Q1",
                  questionNumber: 1,
                  questionLabel: "Q1",
                  status: "answered",
                  linkedPages: [1],
                },
                {
                  questionKey: "Q2",
                  questionNumber: 2,
                  questionLabel: "Q2",
                  status: "review",
                  markedForReview: true,
                  linkedPages: [2],
                },
              ],
            },
          },
        ],
      },
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.data.syncedCount, 2);
    assert.equal(syncRes.data.conflictCount, 0);
    assert.equal(syncRes.data.pages.length, 3);

    const statusRes = await api(`/tablet-sheets/${attemptId}/status`, { token: student1Token });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.pageCount, 3);

    const revHist = await api(`/tablet-sheets/${attemptId}/revisions`, { token: student1Token });
    assert.equal(revHist.status, 200);
    assert.ok(revHist.data.revisionHistory.length >= 4);
  });

  await t.test("5. Unauthorized student access & pre-submission teacher isolation", async () => {
    // Student 2 cannot read or write Student 1's attempt
    assert.equal((await api(`/tablet-sheets/${attemptId}`, { token: student2Token })).status, 404);
    assert.equal((await api(`/tablet-sheets/${attemptId}/status`, { token: student2Token })).status, 404);
    assert.equal(
      (await api(`/tablet-sheets/${attemptId}/pages/1/image`, { token: student2Token })).status,
      403
    );
    assert.equal(
      (
        await api(`/tablet-sheets/${attemptId}/page`, {
          method: "PUT",
          token: student2Token,
          body: { pageNumber: 1, strokes: sampleStrokes("hack") },
        })
      ).status,
      404
    );

    // Teachers MUST NOT see unsubmitted In Progress draft scripts
    const preReview = await api(`/tablet-sheets/${attemptId}/review`, { token: teacher1Token });
    assert.equal(preReview.status, 409);
    const preEval = await api(`/evaluations/attempt/${attemptId}`, { token: teacher1Token });
    assert.equal(preEval.status, 409);
  });

  await t.test("6. Idempotent final submission, post-submit lock, and teacher evaluation", async () => {
    const sub1 = await api(`/tablet-sheets/${attemptId}/submit`, {
      method: "POST",
      token: student1Token,
      body: { idempotencyKey: "final-sub-key-1" },
    });
    assert.equal(sub1.status, 200);
    assert.equal(sub1.data.submitted, true);
    assert.ok(sub1.data.receipt);

    // Network retry with same idempotencyKey succeeds idempotently without creating duplicate
    const subRetry = await api(`/tablet-sheets/${attemptId}/submit`, {
      method: "POST",
      token: student1Token,
      body: { idempotencyKey: "final-sub-key-1" },
    });
    assert.equal(subRetry.status, 200);
    assert.equal(subRetry.data.deduplicated, true);
    assert.equal(subRetry.data.receipt, sub1.data.receipt);

    // Different submit call is blocked with 409
    const subOther = await api(`/tablet-sheets/${attemptId}/submit`, {
      method: "POST",
      token: student1Token,
      body: { idempotencyKey: "other-key" },
    });
    assert.equal(subOther.status, 409);

    // Post-submit modifications blocked
    assert.equal(
      (
        await api(`/tablet-sheets/${attemptId}/page`, {
          method: "PUT",
          token: student1Token,
          body: { pageNumber: 1, strokes: sampleStrokes("late") },
        })
      ).status,
      409
    );
    assert.equal(
      (
        await api(`/tablet-sheets/${attemptId}/sync`, {
          method: "POST",
          token: student1Token,
          body: { operations: [] },
        })
      ).status,
      409
    );

    // Unassigned teacher blocked; assigned teacher receives complete submitted strokes & image
    assert.equal((await api(`/tablet-sheets/${attemptId}/review`, { token: teacher2Token })).status, 403);
    const reviewRes = await api(`/tablet-sheets/${attemptId}/review`, { token: teacher1Token });
    assert.equal(reviewRes.status, 200);
    assert.equal(reviewRes.data.sheet.pages.length, 3);
    assert.equal(reviewRes.data.sheet.pages[0].strokes.length, 2);

    const teacherImg = await api(`/tablet-sheets/${attemptId}/pages/1/image`, { token: teacher1Token });
    assert.equal(teacherImg.status, 200);

    // Finalize evaluation
    const finalEval = await api(`/evaluations/attempt/${attemptId}/submit`, {
      method: "POST",
      token: teacher1Token,
      body: {
        maxMarks: 50,
        generalNotes: "Strong answers",
        questionMarks: [
          { questionKey: "Q1", questionLabel: "Q1", maxMarks: 10, awardedMarks: 9 },
          { questionKey: "Q2", questionLabel: "Q2", maxMarks: 15, awardedMarks: 13 },
          { questionKey: "Q3", questionLabel: "Q3", maxMarks: 25, awardedMarks: 22 },
        ],
      },
    });
    assert.equal(finalEval.status, 200);
    assert.equal(finalEval.data.attemptStatus, "Evaluated");
    const result = await Result.findOne({ exam: examId, student: student1._id }).lean();
    assert.equal(result.marksObtained, 44);
  });

  await t.test("7. Expired attempt deadline enforcement", async () => {
    const expiredExam = await Exam.create({
      title: "Expired Exam",
      subject: "OS",
      scheduledAt: new Date(Date.now() - 120 * 60000),
      durationMinutes: 60,
      status: "Active",
      createdBy: admin._id,
    });
    const expiredAttempt = await ExamAttempt.create({
      exam: expiredExam._id,
      student: student1._id,
      deadlineAt: new Date(Date.now() - 60000),
      status: "In Progress",
      submissionReceipt: "expired-test-receipt-2",
    });

    assert.equal(
      (
        await api(`/tablet-sheets/${expiredAttempt._id}/page`, {
          method: "PUT",
          token: student1Token,
          body: { pageNumber: 1, strokes: sampleStrokes("exp") },
        })
      ).status,
      409
    );
    assert.equal(
      (
        await api(`/tablet-sheets/${expiredAttempt._id}/sync`, {
          method: "POST",
          token: student1Token,
          body: { operations: [] },
        })
      ).status,
      409
    );
  });
});

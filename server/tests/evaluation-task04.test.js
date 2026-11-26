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
import Question from "../src/models/Question.js";
import TabletAnswerSheet from "../src/models/TabletAnswerSheet.js";
import Evaluation from "../src/models/Evaluation.js";
import Result from "../src/models/Result.js";

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam_test_task04";

let server;
let baseUrl;
let tempStorageDir;

async function api(route, { method = "GET", token, body } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, data: json };
}

test("Task 04: Evaluation dashboard, annotations, server marks calculation, lock, re-evaluation & result publication", async (t) => {
  tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "campusexam-task04-"));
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
    { name: "Admin", email: "admin4@test.edu", passwordHash, role: "Admin", department: "CSE", active: true },
    { name: "HOD", email: "hod4@test.edu", passwordHash, role: "HOD", department: "CSE", active: true },
    {
      name: "Teacher One",
      email: "t1_4@test.edu",
      passwordHash,
      role: "Teacher",
      department: "CSE",
      active: true,
    },
    {
      name: "Teacher Two",
      email: "t2_4@test.edu",
      passwordHash,
      role: "Teacher",
      department: "CSE",
      active: true,
    },
    {
      name: "Student One",
      email: "s1_4@test.edu",
      passwordHash,
      role: "Student",
      department: "CSE",
      active: true,
    },
  ]);

  const dept = await Department.create({ name: "CSE", code: "CSE", hod: hod._id, active: true });
  const course = await Course.create({
    name: "B.E. CSE",
    code: "BE-CSE",
    department: dept._id,
    durationSemesters: 8,
    active: true,
  });
  const subject = await Subject.create({
    name: "Computer Networks",
    code: "CS503",
    course: course._id,
    semester: 5,
    credits: 3,
    maxMarks: 30,
    passMarks: 12,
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
    examTitle: "CN IA-2",
    examType: "Internal Assessment",
    durationMinutes: 60,
    maxMarks: 30,
    instructions: "Answer neatly.",
    paperText: "1. Explain TCP congestion control. (15 marks)\n2. Explain OSPF routing. (15 marks)",
    status: "Approved",
    reviewer: hod._id,
  });

  const login = async (email) =>
    (await api("/auth/login", { method: "POST", body: { email, password: "Campus@1234" } })).data.token;
  const [adminToken, hodToken, teacher1Token, teacher2Token, student1Token] = await Promise.all([
    login("admin4@test.edu"),
    login("hod4@test.edu"),
    login("t1_4@test.edu"),
    login("t2_4@test.edu"),
    login("s1_4@test.edu"),
  ]);

  const exRes = await api(`/exams/from-approved-paper/${paper._id}`, {
    method: "POST",
    token: adminToken,
    body: { scheduledAt: new Date(Date.now() - 5 * 60000).toISOString(), assignedStudents: [student1._id] },
  });
  assert.equal(exRes.status, 201);
  const examId = exRes.data._id;

  const q1 = await Question.create({
    exam: examId,
    subject: "Computer Networks",
    createdBy: teacher1._id,
    type: "DESCRIPTIVE",
    prompt: "Explain TCP congestion control.",
    marks: 15,
    position: 1,
  });
  const q2 = await Question.create({
    exam: examId,
    subject: "Computer Networks",
    createdBy: teacher1._id,
    type: "DESCRIPTIVE",
    prompt: "Explain OSPF routing.",
    marks: 15,
    position: 2,
  });

  const startRes = await api(`/attempts/exam/${examId}/start`, { method: "POST", token: student1Token });
  const attemptId = startRes.data.attempt._id;

  const originalStrokes = [
    {
      id: "st-orig-1",
      tool: "pen",
      color: "#1e3a8a",
      width: 2.8,
      alpha: 1,
      points: [
        [100, 140, 0.5],
        [220, 190, 0.7],
      ],
    },
  ];
  await api(`/tablet-sheets/${attemptId}/page`, {
    method: "PUT",
    token: student1Token,
    body: {
      pageId: "pg-1",
      pageNumber: 1,
      questionId: q1._id,
      questionLabel: "Q1",
      strokes: originalStrokes,
      hasInk: true,
      contentHash: "orig-1",
    },
  });
  await api(`/tablet-sheets/${attemptId}/page`, {
    method: "PUT",
    token: student1Token,
    body: {
      pageId: "pg-2",
      pageNumber: 2,
      questionId: q2._id,
      questionLabel: "Q2",
      strokes: originalStrokes,
      hasInk: true,
      contentHash: "orig-2",
    },
  });
  await api(`/tablet-sheets/${attemptId}/submit`, {
    method: "POST",
    token: student1Token,
    body: { idempotencyKey: "sub-t4" },
  });

  await t.test("1. Teacher dashboard & pending queue scope + unauthorized isolation", async () => {
    const dash1 = await api("/evaluations/dashboard", { token: teacher1Token });
    assert.equal(dash1.status, 200);
    assert.equal(dash1.data.summary.assignedExams, 1);
    assert.equal(dash1.data.summary.pendingEvaluations, 1);

    const dash2 = await api("/evaluations/dashboard", { token: teacher2Token });
    assert.equal(dash2.status, 200);
    assert.equal(dash2.data.summary.assignedExams, 0);

    assert.equal((await api(`/evaluations/attempt/${attemptId}`, { token: teacher2Token })).status, 403);
  });

  await t.test(
    "2. Marks validation, server-side calculation, annotations separation & draft autosave",
    async () => {
      // Reject marks > maxMarks
      const badMax = await api(`/evaluations/attempt/${attemptId}`, {
        method: "PUT",
        token: teacher1Token,
        body: {
          maxMarks: 30,
          questionMarks: [
            {
              questionId: q1._id,
              questionKey: String(q1._id),
              questionLabel: "Q1",
              maxMarks: 15,
              awardedMarks: 18,
            },
          ],
        },
      });
      assert.equal(badMax.status, 400);

      // Reject foreign questionId
      const fakeQId = new mongoose.Types.ObjectId();
      const badQ = await api(`/evaluations/attempt/${attemptId}`, {
        method: "PUT",
        token: teacher1Token,
        body: {
          maxMarks: 30,
          questionMarks: [
            {
              questionId: fakeQId,
              questionKey: String(fakeQId),
              questionLabel: "Q9",
              maxMarks: 10,
              awardedMarks: 5,
            },
          ],
        },
      });
      assert.equal(badQ.status, 400);

      // Save draft with partial marks, separate teacher annotations, structured feedback, and faked client totalAwarded (999)
      const annotations = [
        { id: "ann-1", pageNumber: 1, type: "check", color: "#16a34a", x: 180, y: 150 },
        {
          id: "ann-2",
          pageNumber: 1,
          type: "comment",
          color: "#4f46e5",
          x: 240,
          y: 200,
          text: "Good congestion window diagram",
        },
        { id: "ann-3", pageNumber: 2, type: "underline", color: "#dc2626", x: 110, y: 160, w: 150, h: 0 },
      ];
      const draftRes = await api(`/evaluations/attempt/${attemptId}`, {
        method: "PUT",
        token: teacher1Token,
        body: {
          maxMarks: 30,
          totalAwarded: 999, // Must be ignored by server!
          questionMarks: [
            {
              questionId: q1._id,
              questionKey: String(q1._id),
              questionLabel: "Q1",
              section: "Part A",
              maxMarks: 15,
              awardedMarks: 12.5,
              status: "evaluated",
              note: "Good slow-start explanation",
            },
            {
              questionId: q2._id,
              questionKey: String(q2._id),
              questionLabel: "Q2",
              section: "Part B",
              maxMarks: 15,
              awardedMarks: 10,
              status: "evaluated",
              note: "Include LSA types",
            },
          ],
          annotations,
          structuredFeedback: {
            strengths: "Clear TCP diagrams",
            improvements: "Elaborate OSPF LSA flooding",
            suggestions: "Practice routing table examples",
            overallRemarks: "Solid performance",
          },
        },
      });
      assert.equal(draftRes.status, 200);
      assert.equal(draftRes.data.evaluation.totalAwarded, 22.5);
      assert.equal(draftRes.data.evaluation.percentage, 75);
      assert.equal(draftRes.data.evaluation.grade, "A");
      assert.equal(draftRes.data.evaluation.sectionMarks.length, 2);
      assert.equal(draftRes.data.evaluation.annotations.length, 3);
      assert.equal(draftRes.data.evaluation.revision, 1);

      // Student original TabletAnswerSheet MUST remain completely unchanged!
      const rawSheet = await TabletAnswerSheet.findOne({ attempt: attemptId }).lean();
      assert.equal(rawSheet.pages[0].strokes.length, 1);
      assert.equal(rawSheet.pages[0].strokes[0].id, "st-orig-1");

      // Student MUST NOT see unpublished draft evaluation or draft result
      const studResultsBefore = await api("/results", { token: student1Token });
      assert.equal(studResultsBefore.status, 200);
      assert.equal(studResultsBefore.data.length, 0);
    }
  );

  await t.test(
    "3. Evaluation finalization locks draft, creates Draft Result, and Approval/Publication exposes Result",
    async () => {
      const finRes = await api(`/evaluations/attempt/${attemptId}/submit`, {
        method: "POST",
        token: teacher1Token,
        body: {
          maxMarks: 30,
          questionMarks: [
            {
              questionId: q1._id,
              questionKey: String(q1._id),
              questionLabel: "Q1",
              section: "Part A",
              maxMarks: 15,
              awardedMarks: 13,
              status: "evaluated",
              note: "Good",
            },
            {
              questionId: q2._id,
              questionKey: String(q2._id),
              questionLabel: "Q2",
              section: "Part B",
              maxMarks: 15,
              awardedMarks: 11,
              status: "evaluated",
              note: "Good",
            },
          ],
        },
      });
      assert.equal(finRes.status, 200);
      assert.equal(finRes.data.evaluation.locked, true);
      assert.equal(finRes.data.evaluation.totalAwarded, 24);
      assert.equal(finRes.data.attemptStatus, "Evaluated");
      const resultId = finRes.data.result._id;

      // Locked evaluation rejects ordinary PUT edits
      const lockedPut = await api(`/evaluations/attempt/${attemptId}`, {
        method: "PUT",
        token: teacher1Token,
        body: {
          maxMarks: 30,
          questionMarks: [
            {
              questionId: q1._id,
              questionKey: String(q1._id),
              questionLabel: "Q1",
              maxMarks: 15,
              awardedMarks: 15,
            },
          ],
        },
      });
      assert.equal(lockedPut.status, 409);

      // Still hidden from student while Draft
      assert.equal((await api("/results", { token: student1Token })).data.length, 0);

      // HOD approves -> still hidden until published
      const appRes = await api(`/results/${resultId}/approve`, { method: "PATCH", token: hodToken });
      assert.equal(appRes.status, 200);
      assert.equal(appRes.data.status, "Approved");
      assert.equal((await api("/results", { token: student1Token })).data.length, 0);

      // Teacher2 cannot publish Teacher1's exam result
      assert.equal(
        (await api(`/results/${resultId}/publish`, { method: "POST", token: teacher2Token })).status,
        403
      );

      // Teacher1 or Admin publishes -> student can now see marks, feedback, and question-wise marks
      const pubRes = await api(`/results/${resultId}/publish`, {
        method: "POST",
        token: teacher1Token,
        body: { showQuestionWiseMarks: true },
      });
      assert.equal(pubRes.status, 200);
      assert.equal(pubRes.data.status, "Published");

      const studResults = await api("/results", { token: student1Token });
      assert.equal(studResults.status, 200);
      assert.equal(studResults.data.length, 1);
      assert.equal(studResults.data[0].marksObtained, 24);
      assert.equal(studResults.data[0].questionWiseMarks.length, 2);
      assert.equal(studResults.data[0].structuredFeedback.strengths, "Clear TCP diagrams");
    }
  );

  await t.test(
    "4. Controlled Re-evaluation preserves audit history & creates Revised Result v2",
    async () => {
      // Reject without reason
      const noReason = await api(`/evaluations/attempt/${attemptId}/re-evaluate`, {
        method: "POST",
        token: teacher1Token,
        body: { reason: "fix", maxMarks: 30, questionMarks: [] },
      });
      assert.equal(noReason.status, 400);

      // Valid re-evaluation
      const reRes = await api(`/evaluations/attempt/${attemptId}/re-evaluate`, {
        method: "POST",
        token: teacher1Token,
        body: {
          reason: "Awarded 2 additional step marks for OSPF area diagram on Page 2",
          maxMarks: 30,
          questionMarks: [
            {
              questionId: q1._id,
              questionKey: String(q1._id),
              questionLabel: "Q1",
              section: "Part A",
              maxMarks: 15,
              awardedMarks: 13,
              status: "evaluated",
              note: "Good",
            },
            {
              questionId: q2._id,
              questionKey: String(q2._id),
              questionLabel: "Q2",
              section: "Part B",
              maxMarks: 15,
              awardedMarks: 13,
              status: "evaluated",
              note: "Updated after diagram review",
            },
          ],
        },
      });
      assert.equal(reRes.status, 200);
      assert.equal(reRes.data.evaluation.totalAwarded, 26);
      assert.equal(reRes.data.evaluation.revisionHistory.length, 3);
      assert.equal(reRes.data.evaluation.revisionHistory[2].action, "re_evaluated");

      // Verify Result v2 created as Revised while v1 remains preserved
      const allVersions = await Result.find({ exam: examId, student: student1._id })
        .sort({ version: 1 })
        .lean();
      assert.equal(allVersions.length, 2);
      assert.equal(allVersions[0].marksObtained, 24);
      assert.equal(allVersions[1].version, 2);
      assert.equal(allVersions[1].status, "Revised");
      assert.equal(allVersions[1].marksObtained, 26);
      assert.equal(String(allVersions[1].previousVersion), String(allVersions[0]._id));
    }
  );
});

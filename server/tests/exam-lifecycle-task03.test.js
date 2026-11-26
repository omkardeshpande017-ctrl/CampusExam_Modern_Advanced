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
import Question from "../src/models/Question.js";
import { buildExamQuestionModel } from "../../client/src/features/exams/utils/paperParser.js";

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam_test_task03";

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

test("Task 03: Question parser handles sections, subquestions, optional flags & marks", () => {
  const parsed = buildExamQuestionModel(
    {
      title: "Algorithms",
      questionPaperText:
        "PART A — Compulsory\n1. Define asymptotic complexity. (5 marks)\na) Big-O notation (2 marks)\nb) Theta notation (3 marks)\nPART B — Answer any 1 (Optional)\n2. Implement Dijkstra's algorithm. (15 marks)",
    },
    []
  );
  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.questions.length, 2);
  assert.equal(parsed.questions[0].subquestions.length, 2);
  assert.equal(parsed.questions[0].optional, false);
  assert.equal(parsed.questions[1].optional, true);
  assert.equal(parsed.questions[1].marks, 15);
});

test("Task 03: Assignment eligibility, question security, question statuses & monitoring", async (t) => {
  tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "campusexam-task03-"));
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
  const [admin, hod, teacher1, teacher2, student1, student2] = await User.create([
    { name: "Admin", email: "admin3@test.edu", passwordHash, role: "Admin", department: "CSE", active: true },
    { name: "HOD", email: "hod3@test.edu", passwordHash, role: "HOD", department: "CSE", active: true },
    {
      name: "Teacher One",
      email: "t1_3@test.edu",
      passwordHash,
      role: "Teacher",
      department: "CSE",
      active: true,
    },
    {
      name: "Teacher Two",
      email: "t2_3@test.edu",
      passwordHash,
      role: "Teacher",
      department: "CSE",
      active: true,
    },
    {
      name: "Assigned Student",
      email: "s1_3@test.edu",
      passwordHash,
      role: "Student",
      department: "CSE",
      active: true,
    },
    {
      name: "Unassigned Student",
      email: "s2_3@test.edu",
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
    name: "Algorithms",
    code: "CS502",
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
    examTitle: "Algorithms End-Sem",
    examType: "End-Semester",
    durationMinutes: 120,
    maxMarks: 50,
    instructions: "Use diagrams.",
    paperText: "1. Explain Merge Sort. (25 marks)\n2. Explain Dynamic Programming. (25 marks)",
    status: "Approved",
    reviewer: hod._id,
  });

  const login = async (email) =>
    (await api("/auth/login", { method: "POST", body: { email, password: "Campus@1234" } })).data.token;
  const [adminToken, teacher1Token, teacher2Token, student1Token, student2Token] = await Promise.all([
    login("admin3@test.edu"),
    login("t1_3@test.edu"),
    login("t2_3@test.edu"),
    login("s1_3@test.edu"),
    login("s2_3@test.edu"),
  ]);

  // Schedule future exam first to verify paper text is hidden before start
  const futureExamRes = await api("/exams", {
    method: "POST",
    token: adminToken,
    body: {
      title: "Future OS Exam",
      subject: "Operating Systems",
      subjectCode: "CS401",
      scheduledAt: new Date(Date.now() + 60 * 60000).toISOString(),
      durationMinutes: 60,
      maxMarks: 40,
      questionPaperText: "1. Secret future question",
      assignedStudents: [student1._id],
    },
  });
  assert.equal(futureExamRes.status, 201);
  const futureExamId = futureExamRes.data._id;

  const s1FutureList = await api("/exams", { token: student1Token });
  assert.equal(s1FutureList.status, 200);
  assert.equal(s1FutureList.data[0].questionPaperText, ""); // Hidden before start time!

  // Schedule live exam assigned ONLY to student1
  const liveExamRes = await api(`/exams/from-approved-paper/${paper._id}`, {
    method: "POST",
    token: adminToken,
    body: { scheduledAt: new Date(Date.now() - 5 * 60000).toISOString(), assignedStudents: [student1._id] },
  });
  assert.equal(liveExamRes.status, 201);
  const liveExamId = liveExamRes.data._id;

  await Question.create({
    exam: liveExamId,
    subject: "Algorithms",
    createdBy: teacher1._id,
    type: "DESCRIPTIVE",
    prompt: "Explain Merge Sort.",
    marks: 25,
    answerKey: "Divide and conquer",
    position: 1,
  });

  await t.test("Student assignment & question-bank security enforcement", async () => {
    // Student cannot read question-bank directly
    assert.equal((await api(`/question-bank/exam/${liveExamId}`, { token: student1Token })).status, 403);

    // Unassigned student2 cannot see exam, check eligibility, or start attempt
    const s2List = await api("/exams", { token: student2Token });
    assert.equal(s2List.data.length, 0);
    assert.equal((await api(`/exams/${liveExamId}`, { token: student2Token })).status, 403);

    const s2Elig = await api(`/exams/${liveExamId}/eligibility`, { token: student2Token });
    assert.equal(s2Elig.status, 200);
    assert.equal(s2Elig.data.eligible, false);
    assert.equal(s2Elig.data.assigned, false);

    assert.equal(
      (await api(`/attempts/exam/${liveExamId}/start`, { method: "POST", token: student2Token })).status,
      403
    );

    // Assigned student1 passes eligibility and starts
    const s1Elig = await api(`/exams/${liveExamId}/eligibility`, { token: student1Token });
    assert.equal(s1Elig.data.eligible, true);
    assert.equal(s1Elig.data.questionCount, 1);
  });

  await t.test(
    "Question statuses (visited / partial / answered / review) & monitoring dashboard",
    async () => {
      const startRes = await api(`/attempts/exam/${liveExamId}/start`, {
        method: "POST",
        token: student1Token,
      });
      assert.equal(startRes.status, 201);
      const attId = startRes.data.attempt._id;

      // Save page with partial & answered question states
      const saveRes = await api(`/tablet-sheets/${attId}/page`, {
        method: "PUT",
        token: student1Token,
        body: {
          pageId: "pg-t3-1",
          pageNumber: 1,
          questionLabel: "Q1",
          strokes: [
            {
              id: "st1",
              tool: "pen",
              color: "#1e3a8a",
              width: 2.8,
              alpha: 1,
              points: [
                [100, 140, 0.5],
                [140, 160, 0.6],
                [180, 175, 0.5],
                [210, 190, 0.6],
                [240, 205, 0.5],
                [270, 220, 0.6],
              ],
            },
            {
              id: "st2",
              tool: "pen",
              color: "#1e3a8a",
              width: 2.8,
              alpha: 1,
              points: [
                [100, 240, 0.5],
                [140, 260, 0.6],
                [180, 275, 0.5],
                [210, 290, 0.6],
                [240, 305, 0.5],
                [270, 320, 0.6],
              ],
            },
          ],
          hasInk: true,
          contentHash: "t3-hash-1",
          questionStates: [
            {
              questionKey: "Q1",
              questionNumber: 1,
              questionLabel: "Q1",
              status: "answered",
              visited: true,
              strokeCount: 2,
              linkedPages: [1],
            },
            {
              questionKey: "Q2",
              questionNumber: 2,
              questionLabel: "Q2",
              status: "partially_answered",
              visited: true,
              strokeCount: 1,
              linkedPages: [],
            },
          ],
        },
      });
      assert.equal(saveRes.status, 200);
      assert.equal(saveRes.data.questionStates[0].status, "answered");
      assert.equal(saveRes.data.questionStates[1].status, "partially_answered");

      // Monitoring API: Admin & Teacher1 see live participation without handwriting strokes
      const t1Mon = await api("/operations/monitoring", { token: teacher1Token });
      assert.equal(t1Mon.status, 200);
      assert.equal(t1Mon.data.exams.length, 1);
      assert.equal(t1Mon.data.exams[0].activeCount, 1);
      assert.equal(t1Mon.data.exams[0].participants[0].pageCount, 1);
      assert.equal(t1Mon.data.exams[0].participants[0].strokes, undefined);

      // Unassigned Teacher2 sees 0 exams
      const t2Mon = await api("/operations/monitoring", { token: teacher2Token });
      assert.equal(t2Mon.status, 200);
      assert.equal(t2Mon.data.exams.length, 0);

      // Admin sees both exams & can reassign students
      const admMon = await api("/operations/monitoring", { token: adminToken });
      assert.equal(admMon.status, 200);
      assert.equal(admMon.data.exams.length, 2);

      const assignRes = await api(`/exams/${futureExamId}/assign-students`, {
        method: "PATCH",
        token: adminToken,
        body: { studentIds: [student1._id, student2._id] },
      });
      assert.equal(assignRes.status, 200);
      assert.equal(assignRes.data.assignedCount, 2);
    }
  );
});

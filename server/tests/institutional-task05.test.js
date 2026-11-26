import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import app from "../src/app.js";
import User from "../src/models/User.js";
import Exam from "../src/models/Exam.js";
import Result from "../src/models/Result.js";

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam_test_task05";

let server;
let baseUrl;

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
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

async function loginAs(email, password = "Campus@1234") {
  const res = await api("/auth/login", { method: "POST", body: { email, password } });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.data.token;
}

test("Task 05: Complete Admin & HOD Institutional Examination Administration", async (t) => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  const passwordHash = await bcrypt.hash("Campus@1234", 10);
  const [admin, hodCse, teacherCse, studentCse] = await User.create([
    {
      name: "Chief Admin",
      email: "admin5@test.edu",
      passwordHash,
      role: "Admin",
      department: "Administration",
      active: true,
    },
    {
      name: "HOD CSE",
      email: "hod_cse5@test.edu",
      passwordHash,
      role: "HOD",
      department: "Computer Science",
      active: true,
    },
    {
      name: "Teacher CSE",
      email: "teacher_cse5@test.edu",
      passwordHash,
      role: "Teacher",
      department: "Computer Science",
      active: true,
    },
    {
      name: "Student CSE",
      email: "student_cse5@test.edu",
      studentId: "CSE202601",
      passwordHash,
      role: "Student",
      department: "Computer Science",
      semester: 5,
      section: "A",
      active: true,
    },
  ]);

  const adminToken = await loginAs(admin.email);
  const hodToken = await loginAs(hodCse.email);
  const teacherToken = await loginAs(teacherCse.email);
  const studentToken = await loginAs(studentCse.email);

  // 1. Academic structure CRUD + edit
  const deptCse = await api("/academics/departments", {
    method: "POST",
    token: adminToken,
    body: { name: "Computer Science", code: "CSE", hod: hodCse._id },
  });
  assert.equal(deptCse.status, 201);

  const deptEce = await api("/academics/departments", {
    method: "POST",
    token: adminToken,
    body: { name: "Electronics", code: "ECE" },
  });
  assert.equal(deptEce.status, 201);

  const updDept = await api(`/academics/departments/${deptCse.data._id}`, {
    method: "PATCH",
    token: adminToken,
    body: { name: "Computer Science", code: "CSE", hod: hodCse._id },
  });
  assert.equal(updDept.status, 200);

  const courseCse = await api("/academics/courses", {
    method: "POST",
    token: adminToken,
    body: {
      name: "B.Tech CS",
      code: "BTECH-CS",
      department: deptCse.data._id,
      degreeType: "UG",
      durationSemesters: 8,
      sectionConfigs: [
        { name: "A", capacity: 60 },
        { name: "B", capacity: 60 },
      ],
    },
  });
  assert.equal(courseCse.status, 201);
  assert.equal(courseCse.data.degreeType, "UG");

  // Link studentCse to the newly created course
  await User.findByIdAndUpdate(studentCse._id, { course: courseCse.data._id });

  const courseEce = await api("/academics/courses", {
    method: "POST",
    token: adminToken,
    body: {
      name: "B.Tech ECE",
      code: "BTECH-ECE",
      department: deptEce.data._id,
      degreeType: "UG",
      durationSemesters: 8,
    },
  });
  assert.equal(courseEce.status, 201);

  const subjCse = await api("/academics/subjects", {
    method: "POST",
    token: adminToken,
    body: {
      name: "Distributed Systems",
      code: "CS505",
      course: courseCse.data._id,
      semester: 5,
      credits: 4,
      maxMarks: 100,
      examTypes: ["Midterm", "Semester"],
    },
  });
  assert.equal(subjCse.status, 201);

  const subjEce = await api("/academics/subjects", {
    method: "POST",
    token: adminToken,
    body: {
      name: "VLSI Design",
      code: "EC501",
      course: courseEce.data._id,
      semester: 5,
      credits: 4,
      maxMarks: 100,
    },
  });
  assert.equal(subjEce.status, 201);

  // 2. User management: edit, reset password, CSV dry-run & import, export
  const editStu = await api(`/users/${studentCse._id}`, {
    method: "PATCH",
    token: adminToken,
    body: { section: "A", academicYear: "2026-27" },
  });
  assert.equal(editStu.status, 200);

  const csvBody = [
    "name,email,role,department,studentId,course,semester,section",
    "Alice Bulk,alice5@test.edu,Student,Computer Science,CSE202602,B.Tech CS,5,A",
    "Teacher ECE,teacher_ece5@test.edu,Teacher,Electronics,,,,",
    "Bad Row,,Student,Computer Science,,,,",
  ].join("\n");

  const csvDry = await api("/users/import-csv", {
    method: "POST",
    token: adminToken,
    body: { csvText: csvBody, dryRun: true },
  });
  assert.equal(csvDry.status, 200);
  assert.equal(csvDry.data.validCount, 2);
  assert.equal(csvDry.data.errorCount, 1);

  const csvReal = await api("/users/import-csv", {
    method: "POST",
    token: adminToken,
    body: { csvText: csvBody, dryRun: false },
  });
  assert.equal(csvReal.status, 200);
  assert.equal(csvReal.data.createdCount, 2);

  const usersList = await api("/users?search=Alice", { token: adminToken });
  assert.equal(usersList.status, 200);
  assert.equal(usersList.data.items.length, 1);

  const teacherEceUser = await User.findOne({ email: "teacher_ece5@test.edu" }).lean();
  assert.ok(teacherEceUser);

  const credReset = await api(`/users/${teacherEceUser._id}/reset-password`, {
    method: "POST",
    token: adminToken,
    body: { password: "NewPass@2026!" },
  });
  assert.equal(credReset.status, 200);

  const usersCsvRes = await api("/users/export.csv", { token: adminToken });
  assert.equal(usersCsvRes.status, 200);
  assert.ok(String(usersCsvRes.data).includes("CSE202601"));
  assert.ok(!String(usersCsvRes.data).includes("passwordHash"));

  // 3. Faculty allocation + dept mismatch check + workload
  const mismatchAlloc = await api("/faculty-assignments", {
    method: "POST",
    token: adminToken,
    body: {
      teacher: teacherCse._id,
      subject: subjEce.data._id,
      course: courseEce.data._id,
      semester: 5,
      section: "A",
      academicYear: "2026-27",
    },
  });
  assert.equal(mismatchAlloc.status, 400);

  const allocCse = await api("/faculty-assignments", {
    method: "POST",
    token: adminToken,
    body: {
      teacher: teacherCse._id,
      subject: subjCse.data._id,
      course: courseCse.data._id,
      semester: 5,
      section: "A",
      academicYear: "2026-27",
    },
  });
  assert.equal(allocCse.status, 201);

  const allocEce = await api("/faculty-assignments", {
    method: "POST",
    token: adminToken,
    body: {
      teacher: teacherEceUser._id,
      subject: subjEce.data._id,
      course: courseEce.data._id,
      semester: 5,
      section: "A",
      academicYear: "2026-27",
    },
  });
  assert.equal(allocEce.status, 201);

  const workloadRes = await api("/faculty-assignments/workload", { token: hodToken });
  assert.equal(workloadRes.status, 200);
  assert.equal(workloadRes.data.length, 1);

  // 4. Question bank CRUD + versioning + build-paper
  const q1 = await api("/question-bank", {
    method: "POST",
    token: teacherToken,
    body: {
      subject: "Distributed Systems",
      subjectRef: subjCse.data._id,
      semester: 5,
      unit: "Unit 1",
      type: "PROGRAMMING",
      difficulty: "HARD",
      maxMarks: 20,
      prompt: "Implement Raft leader election state transitions.",
    },
  });
  assert.equal(q1.status, 201);

  const q1Upd = await api(`/question-bank/${q1.data._id}`, {
    method: "PATCH",
    token: teacherToken,
    body: { maxMarks: 25 },
  });
  assert.equal(q1Upd.status, 200);
  assert.equal(q1Upd.data.version, 2);

  const builtPaper = await api("/question-bank/build-paper", {
    method: "POST",
    token: teacherToken,
    body: { title: "DS Semester Paper", questionIds: [q1.data._id] },
  });
  assert.equal(builtPaper.status, 200);
  assert.equal(builtPaper.data.totalMarks, 25);

  // 5. Paper submissions + HOD department scoping (403 on ECE) + approval
  const eceTeacherToken = await loginAs("teacher_ece5@test.edu", "NewPass@2026!");
  const paperEce = await api("/paper-submissions", {
    method: "POST",
    token: eceTeacherToken,
    body: {
      subject: subjEce.data._id,
      course: courseEce.data._id,
      semester: 5,
      section: "A",
      examTitle: "ECE VLSI Final",
      examType: "End-Semester",
      durationMinutes: 90,
      maxMarks: 50,
      paperText: "Explain CMOS inverter.",
    },
  });
  assert.equal(paperEce.status, 201);

  // HOD CSE cannot approve ECE paper
  const hodCrossDeptReject = await api(`/paper-submissions/${paperEce.data._id}/review`, {
    method: "PATCH",
    token: hodToken,
    body: { status: "Approved" },
  });
  assert.equal(hodCrossDeptReject.status, 403);

  const paperCse = await api("/paper-submissions", {
    method: "POST",
    token: teacherToken,
    body: {
      subject: subjCse.data._id,
      course: courseCse.data._id,
      semester: 5,
      section: "A",
      examTitle: "CSE Distributed Systems Final",
      examType: "End-Semester",
      durationMinutes: 90,
      maxMarks: 100,
      paperText: builtPaper.data.compiledPaperText,
    },
  });
  assert.equal(paperCse.status, 201);

  // Request changes requires reason
  const missingNoteReject = await api(`/paper-submissions/${paperCse.data._id}/review`, {
    method: "PATCH",
    token: hodToken,
    body: { status: "Changes Requested", reviewNote: "" },
  });
  assert.equal(missingNoteReject.status, 400);

  // HOD CSE approves CSE paper
  const hodApprove = await api(`/paper-submissions/${paperCse.data._id}/review`, {
    method: "PATCH",
    token: hodToken,
    body: { status: "Approved", reviewNote: "Approved by CSE HOD" },
  });
  assert.equal(hodApprove.status, 200);

  // 6. Schedule approved paper with eligible student auto-allocation + conflict check + reschedule
  const startAt = new Date(Date.now() + 3600000).toISOString();
  const eligiblePreview = await api(
    "/exams/eligible-students-preview?department=Computer%20Science&course=B.Tech%20CS&semester=5&section=A",
    { token: adminToken }
  );
  assert.equal(eligiblePreview.status, 200);
  assert.equal(eligiblePreview.data.count, 2); // studentCse + Alice Bulk

  const schedExam = await api(`/exams/from-approved-paper/${paperCse.data._id}`, {
    method: "POST",
    token: adminToken,
    body: { scheduledAt: startAt, durationMinutes: 90, autoAssignEligible: true },
  });
  assert.equal(schedExam.status, 201);
  assert.equal(schedExam.data.assignedStudents.length, 2);

  // Conflict check for overlapping same cohort exam
  const conflictExam = await api("/exams", {
    method: "POST",
    token: adminToken,
    body: {
      title: "Clashing CSE Exam",
      subject: "Compiler Design",
      department: "Computer Science",
      course: "B.Tech CS",
      semester: 5,
      section: "A",
      scheduledAt: startAt,
      durationMinutes: 60,
    },
  });
  assert.equal(conflictExam.status, 409);

  // Reschedule + verify student sees exam
  const newStart = new Date(Date.now() + 7200000).toISOString();
  const resched = await api(`/exams/${schedExam.data._id}/reschedule`, {
    method: "PATCH",
    token: adminToken,
    body: { scheduledAt: newStart, durationMinutes: 90, reason: "Hall optimization" },
  });
  assert.equal(resched.status, 200);

  const stuExams = await api("/exams", { token: studentToken });
  assert.equal(stuExams.status, 200);
  assert.ok(stuExams.data.some((ex) => String(ex._id) === String(schedExam.data._id)));

  // 7. Revaluation workflow: published result -> window -> student apply -> assign reviewer -> recommend -> admin approve revised
  await Exam.findByIdAndUpdate(schedExam.data._id, { status: "Published" });
  const pubResult = await Result.create({
    exam: schedExam.data._id,
    student: studentCse._id,
    subject: "Distributed Systems",
    marksObtained: 68,
    maxMarks: 100,
    percentage: 68,
    grade: "B",
    status: "Published",
    version: 1,
  });

  const revWin = await api("/revaluation/windows", {
    method: "POST",
    token: adminToken,
    body: {
      title: "Sem 5 Revaluation",
      exam: schedExam.data._id,
      deadline: new Date(Date.now() + 86400000).toISOString(),
      fee: 250,
      status: "Open",
    },
  });
  assert.equal(revWin.status, 201);

  const applyRev = await api("/revaluation/applications", {
    method: "POST",
    token: studentToken,
    body: {
      windowId: revWin.data._id,
      resultId: pubResult._id,
      examId: schedExam.data._id,
      subject: "Distributed Systems",
      reason: "Please recheck Q4 Raft diagram scoring",
    },
  });
  assert.equal(applyRev.status, 201);
  assert.equal(applyRev.data.originalMarks, 68);

  const assignRev = await api(`/revaluation/applications/${applyRev.data._id}/assign-reviewer`, {
    method: "PATCH",
    token: hodToken,
    body: { assignedReviewer: teacherCse._id },
  });
  assert.equal(assignRev.status, 200);

  const recRev = await api(`/revaluation/applications/${applyRev.data._id}/recommend`, {
    method: "PATCH",
    token: teacherToken,
    body: { recommendedMarks: 78, reviewerNote: "Added 10 marks for Q4" },
  });
  assert.equal(recRev.status, 200);
  assert.equal(recRev.data.recommendedMarks, 78);

  const decideRev = await api(`/revaluation/applications/${applyRev.data._id}/decision`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "Approved", revisedMarks: 78, resolutionNote: "Marks updated by exam controller" },
  });
  assert.equal(decideRev.status, 200);
  assert.equal(decideRev.data.application.originalMarks, 68);
  assert.equal(decideRev.data.application.revisedMarks, 78);

  const revisedResults = await Result.find({ exam: schedExam.data._id, student: studentCse._id })
    .sort({ version: -1 })
    .lean();
  assert.equal(revisedResults.length, 2);
  assert.equal(revisedResults[0].status, "Revised");
  assert.equal(revisedResults[0].marksObtained, 78);
  assert.equal(revisedResults[1].marksObtained, 68); // Original preserved!

  // 8. Institutional reports, announcements, monitoring & audit logs
  const instAdmin = await api("/reports/institutional", { token: adminToken });
  assert.equal(instAdmin.status, 200);
  assert.equal(instAdmin.data.kpis.totalDepartments, 2);
  assert.equal(instAdmin.data.kpis.totalCourses, 2);

  const instHod = await api("/reports/institutional", { token: hodToken });
  assert.equal(instHod.status, 200);
  assert.equal(instHod.data.kpis.totalExams, 1);

  const hodAnn = await api("/announcements", {
    method: "POST",
    token: hodToken,
    body: {
      title: "CSE Lab Schedule",
      body: "Lab viva starts Monday 9 AM.",
      audienceRole: "Student",
      publishNow: true,
    },
  });
  assert.equal(hodAnn.status, 201);
  assert.equal(hodAnn.data.department, "Computer Science");

  const stuNotifs = await api("/notifications", { token: studentToken });
  assert.equal(stuNotifs.status, 200);
  assert.ok(stuNotifs.data.length >= 2);

  const auditRes = await api("/operations/audit?limit=50", { token: adminToken });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.data.items.some((i) => i.action === "EXAM_RESCHEDULED"));
  assert.ok(auditRes.data.items.some((i) => i.action === "REVALUATION_DECISION"));
});

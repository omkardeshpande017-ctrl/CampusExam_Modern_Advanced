import mongoose from "mongoose";
import Exam from "../models/Exam.js";
import ExamAttempt from "../models/ExamAttempt.js";
import Question from "../models/Question.js";
import User from "../models/User.js";
import Course from "../models/Course.js";
import { examInterval, intervalsOverlap } from "../utils/exam-operations.js";
import { isStudentEligibleForExam } from "../utils/exam-access.js";

/**
 * Formats an exam document for API consumers while hiding question paper text/URLs
 * from students prior to the scheduled examination start timestamp.
 */
export function formatExamResponse(item, userRole) {
  const hasSubmission = Boolean(item.paperSubmission);
  const approved = item.paperSubmission?.status === "Approved";
  const now = Date.now();
  const scheduledMs = item.scheduledAt ? new Date(item.scheduledAt).getTime() : 0;
  const canExposePaper = userRole !== "Student" || !scheduledMs || now >= scheduledMs;

  return {
    ...item,
    subjectCode: item.subjectCode || item.paperSubmission?.subject?.code || "",
    questionPaperText: canExposePaper
      ? hasSubmission
        ? approved
          ? item.paperSubmission.paperText
          : ""
        : item.questionPaperText || ""
      : "",
    questionPaperUrl: canExposePaper
      ? hasSubmission
        ? approved
          ? item.paperSubmission.attachmentUrl
          : ""
        : item.questionPaperUrl || ""
      : "",
    paperInstructions: hasSubmission
      ? approved
        ? item.paperSubmission.instructions
        : ""
      : item.instructions || "",
    maxMarks: hasSubmission ? (approved ? item.paperSubmission.maxMarks : null) : item.maxMarks || null,
    examType: item.paperSubmission?.examType || "",
    assignedStudentCount: Array.isArray(item.assignedStudents) ? item.assignedStudents.length : 0,
  };
}

export async function resolveCourseObjectId(course) {
  if (!course) return null;
  if (mongoose.Types.ObjectId.isValid(course)) return course;
  const trimmed = String(course).trim();
  if (!trimmed) return null;
  const matchedCourse = await Course.findOne({ $or: [{ code: trimmed.toUpperCase() }, { name: trimmed }] })
    .select("_id")
    .lean();
  return matchedCourse ? matchedCourse._id : null;
}

export async function findEligibleStudentsQuery({ course, department, semester, section }) {
  const filter = { role: "Student", active: true };
  if (course) {
    const resolved = await resolveCourseObjectId(course);
    if (!resolved) return [];
    filter.course = resolved;
  }
  if (semester) filter.semester = Number(semester);
  if (section) filter.section = String(section).trim().toUpperCase();
  if (!course && department) {
    filter.department = { $regex: String(department).trim(), $options: "i" };
  }
  return User.find(filter)
    .select("name email studentId department course semester section academicYear")
    .sort({ name: 1 })
    .lean();
}

export async function detectCohortScheduleConflicts({
  scheduledAt,
  durationMinutes,
  course,
  semester,
  section = "A",
  excludeExamId = null,
}) {
  const resolvedCourse = await resolveCourseObjectId(course);
  if (!resolvedCourse || !semester) return [];
  const interval = examInterval(scheduledAt, durationMinutes);
  const filter = {
    status: { $in: ["Scheduled", "Active"] },
    course: resolvedCourse,
    semester: Number(semester),
    section: String(section || "A").toUpperCase(),
  };
  if (excludeExamId) filter._id = { $ne: excludeExamId };
  const peers = await Exam.find(filter).select("title subject scheduledAt durationMinutes").lean();
  return peers.filter((p) => {
    const pEnd = new Date(new Date(p.scheduledAt).getTime() + Number(p.durationMinutes || 60) * 60000);
    return intervalsOverlap(interval.startsAt, interval.endsAt, p.scheduledAt, pEnd);
  });
}

export async function resolveAssignedStudents({
  assignedStudents,
  autoAssignEligible,
  course,
  department,
  semester,
  section,
}) {
  if (Array.isArray(assignedStudents) && assignedStudents.length) {
    return (
      await User.find({ _id: { $in: assignedStudents }, role: "Student", active: true })
        .select("_id")
        .lean()
    ).map((s) => s._id);
  }
  if (autoAssignEligible) {
    return (await findEligibleStudentsQuery({ course, department, semester, section })).map((s) => s._id);
  }
  return [];
}

/**
 * Evaluates whether a student can currently commence, resume, or inspect a scheduled examination.
 */
export async function evaluateStudentEligibility(user, exam) {
  const assigned = isStudentEligibleForExam(user, exam);
  const existingAttempt = await ExamAttempt.findOne({
    exam: exam._id,
    student: user._id,
    status: { $in: ["In Progress", "Submitted", "Evaluated"] },
  }).lean();

  const now = Date.now();
  const startMs = exam.scheduledAt ? new Date(exam.scheduledAt).getTime() : 0;
  const endMs = startMs + Number(exam.durationMinutes || 60) * 60000;
  const questionCount = await Question.countDocuments({ exam: exam._id });

  let eligible = false;
  let reason = "";
  if (!assigned) {
    reason = "You are not assigned to this examination.";
  } else if (existingAttempt?.status === "Submitted" || existingAttempt?.status === "Evaluated") {
    reason = "This examination has already been submitted.";
  } else if (existingAttempt?.status === "In Progress") {
    eligible = true;
    reason = "Active attempt ready to resume.";
  } else if (!["Scheduled", "Active"].includes(exam.status)) {
    reason = `Examination is currently ${exam.status}.`;
  } else if (startMs && now < startMs) {
    reason = `Examination opens at ${new Date(startMs).toLocaleString()}.`;
  } else if (startMs && now > endMs) {
    reason = "The scheduled examination window has ended.";
  } else {
    eligible = true;
    reason = "Eligible to start examination.";
  }

  return {
    eligible,
    assigned,
    reason,
    attemptId: existingAttempt?._id || null,
    attemptStatus: existingAttempt?.status || null,
    questionCount,
    serverTime: new Date(now).toISOString(),
  };
}

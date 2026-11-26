import mongoose from "mongoose";
import { Router } from "express";
import Exam from "../models/Exam.js";
import ExamPaperSubmission from "../models/ExamPaperSubmission.js";
import ExamAttempt from "../models/ExamAttempt.js";
import Question from "../models/Question.js";
import User from "../models/User.js";
import Course from "../models/Course.js";
import FacultyAssignment from "../models/FacultyAssignment.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { canTransitionExam, examInterval, intervalsOverlap } from "../utils/exam-operations.js";
import { isStudentEligibleForExam } from "../utils/exam-access.js";
import { recordAudit } from "../services/audit.service.js";
import { notifyMany, notifyUser } from "../services/notification.service.js";

const router = Router();
router.use(requireAuth);

function formatExamResponse(item, userRole) {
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

async function findEligibleStudentsQuery({ course, department, semester, section }) {
  const filter = { role: "Student", active: true };
  if (course) {
    if (mongoose.Types.ObjectId.isValid(course)) {
      filter.course = course;
    } else {
      const trimmed = String(course).trim();
      const matchedCourse = await Course.findOne({
        $or: [{ code: trimmed.toUpperCase() }, { name: trimmed }],
      })
        .select("_id")
        .lean();
      if (matchedCourse) filter.course = matchedCourse._id;
      else return [];
    }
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

async function resolveCourseObjectId(course) {
  if (!course) return null;
  if (mongoose.Types.ObjectId.isValid(course)) return course;
  const trimmed = String(course).trim();
  if (!trimmed) return null;
  const matchedCourse = await Course.findOne({ $or: [{ code: trimmed.toUpperCase() }, { name: trimmed }] })
    .select("_id")
    .lean();
  return matchedCourse ? matchedCourse._id : null;
}

async function detectCohortScheduleConflicts({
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

router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "Student")
      filter.status = { $in: ["Scheduled", "Active", "Completed", "Published"] };
    if (req.user.role === "HOD" && req.user.department) filter.department = req.user.department;
    const items = await Exam.find(filter)
      .populate({
        path: "paperSubmission",
        select:
          "examTitle examType paperText attachmentUrl instructions status maxMarks durationMinutes subject",
        populate: { path: "subject", select: "name code" },
      })
      .populate({ path: "course", select: "name code" })
      .sort({ scheduledAt: 1 })
      .limit(200)
      .lean();

    const visible =
      req.user.role === "Student" ? items.filter((item) => isStudentEligibleForExam(req.user, item)) : items;

    const examIds = visible.map((x) => x._id);
    const qCounts = await Question.aggregate([
      { $match: { exam: { $in: examIds } } },
      { $group: { _id: "$exam", count: { $sum: 1 } } },
    ]);
    const qMap = new Map(qCounts.map((c) => [String(c._id), c.count]));

    res.json(
      visible.map((x) => ({
        ...formatExamResponse(x, req.user.role),
        questionCount: qMap.get(String(x._id)) || 0,
      }))
    );
  } catch (e) {
    next(e);
  }
});

router.get("/students/directory", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const filter = { role: "Student", active: true };
    if (req.user.role === "HOD" && req.user.department) {
      filter.department = req.user.department;
    }
    const students = await User.find(filter)
      .select("name email studentId department course semester section")
      .sort({ name: 1 })
      .limit(500)
      .lean();
    res.json(students);
  } catch (e) {
    next(e);
  }
});

router.get("/eligible-students-preview", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const { course, department, semester, section } = req.query;
    const effectiveDept = req.user.role === "HOD" && req.user.department ? req.user.department : department;
    const [allActiveStudents, matched] = await Promise.all([
      User.find({ role: "Student" })
        .select("name email studentId department course semester section active")
        .lean(),
      findEligibleStudentsQuery({ course, department: effectiveDept, semester, section }),
    ]);
    const matchedIds = new Set(matched.map((m) => String(m._id)));
    const excluded = allActiveStudents.filter((s) => !matchedIds.has(String(s._id)));
    res.json({
      count: matched.length,
      students: matched,
      totalEligible: matched.length,
      eligibleStudents: matched,
      excludedCount: excluded.length,
      excludedSample: excluded.slice(0, 20),
    });
  } catch (e) {
    next(e);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const item = await Exam.findById(req.params.id)
      .populate({
        path: "paperSubmission",
        select:
          "examTitle examType paperText attachmentUrl instructions status maxMarks durationMinutes subject",
        populate: { path: "subject", select: "name code" },
      })
      .populate({ path: "course", select: "name code" })
      .lean();
    if (!item) return res.status(404).json({ message: "Exam not found" });
    if (req.user.role === "Student") {
      if (!["Scheduled", "Active", "Completed", "Published"].includes(item.status)) {
        return res.status(403).json({ message: "Exam is not available" });
      }
      if (!isStudentEligibleForExam(req.user, item)) {
        return res.status(403).json({ message: "You are not assigned to this examination." });
      }
    }
    const questionCount = await Question.countDocuments({ exam: item._id });
    res.json({
      ...formatExamResponse(item, req.user.role),
      questionCount,
      serverTime: new Date().toISOString(),
    });
  } catch (e) {
    next(e);
  }
});

router.get("/:id/eligibility", allowRoles("Student"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.id)
      .populate({
        path: "paperSubmission",
        select: "examTitle examType instructions status maxMarks durationMinutes subject paperText",
        populate: { path: "subject", select: "name code" },
      })
      .lean();
    if (!exam) return res.status(404).json({ message: "Exam not found" });

    const assigned = isStudentEligibleForExam(req.user, exam);
    const existingAttempt = await ExamAttempt.findOne({
      exam: exam._id,
      student: req.user._id,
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

    res.json({
      eligible,
      assigned,
      reason,
      attemptId: existingAttempt?._id || null,
      attemptStatus: existingAttempt?.status || null,
      questionCount,
      serverTime: new Date(now).toISOString(),
    });
  } catch (e) {
    next(e);
  }
});

router.patch("/:id/assign-students", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.id);
    if (!exam) return res.status(404).json({ message: "Exam not found" });
    if (
      req.user.role === "HOD" &&
      req.user.department &&
      exam.department &&
      exam.department !== req.user.department
    ) {
      return res.status(403).json({ message: "This examination is outside your department." });
    }
    const studentIds = Array.isArray(req.body.studentIds) ? req.body.studentIds : [];
    const uniqueIds = [...new Set(studentIds.map(String))];
    const validStudents = await User.find({ _id: { $in: uniqueIds }, role: "Student", active: true })
      .select("_id")
      .lean();
    exam.assignedStudents = validStudents.map((s) => s._id);
    await exam.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "EXAM_STUDENTS_ASSIGNED",
        resourceType: "Exam",
        resourceId: exam._id,
        after: { assignedCount: exam.assignedStudents.length },
      },
      req
    );
    await notifyMany(exam.assignedStudents, {
      title: "Examination Assigned",
      message: `You have been assigned to "${exam.title}" (${exam.subject}) scheduled on ${new Date(exam.scheduledAt).toLocaleString()}.`,
      type: "ExamAssignment",
      metadata: { examId: exam._id },
    });
    res.json({
      examId: exam._id,
      assignedStudents: exam.assignedStudents,
      assignedCount: exam.assignedStudents.length,
    });
  } catch (e) {
    next(e);
  }
});

router.post("/", allowRoles("Admin"), async (req, res, next) => {
  try {
    const {
      title,
      subject,
      subjectCode = "",
      scheduledAt,
      durationMinutes = 60,
      maxMarks = null,
      status = "Scheduled",
      department = req.user.department,
      course = null,
      semester = null,
      section = "A",
      instructions = "",
      questionPaperText = "",
      assignedStudents = [],
      autoAssignEligible = false,
    } = req.body;
    if (!title?.trim() || !subject?.trim() || !scheduledAt) {
      return res.status(400).json({ message: "Title, subject and scheduled date are required" });
    }

    const resolvedCourse = await resolveCourseObjectId(course);
    if (course && !resolvedCourse) {
      return res.status(400).json({ message: `Course "${course}" was not found.` });
    }

    const conflicts = await detectCohortScheduleConflicts({
      scheduledAt,
      durationMinutes,
      course: resolvedCourse,
      semester,
      section,
    });
    if (conflicts.length > 0) {
      return res.status(409).json({
        message: `Schedule conflict with ${conflicts[0].title} for the same course/semester/section.`,
        conflicts,
      });
    }

    let finalStudents = [];
    if (Array.isArray(assignedStudents) && assignedStudents.length) {
      finalStudents = (
        await User.find({ _id: { $in: assignedStudents }, role: "Student", active: true })
          .select("_id")
          .lean()
      ).map((s) => s._id);
    } else if (autoAssignEligible) {
      finalStudents = (
        await findEligibleStudentsQuery({ course: resolvedCourse, department, semester, section })
      ).map((s) => s._id);
    }

    const exam = await Exam.create({
      title,
      subject,
      subjectCode,
      scheduledAt,
      durationMinutes,
      maxMarks: maxMarks ? Number(maxMarks) : null,
      status,
      instructions,
      questionPaperText,
      assignedStudents: finalStudents,
      createdBy: req.user._id,
      department,
      course: resolvedCourse,
      semester: semester ? Number(semester) : null,
      section: String(section || "A").toUpperCase(),
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "EXAM_CREATED",
        resourceType: "Exam",
        resourceId: exam._id,
        after: { title: exam.title, status: exam.status, assignedCount: finalStudents.length },
      },
      req
    );
    if (finalStudents.length) {
      await notifyMany(finalStudents, {
        title: "New Examination Scheduled",
        message: `"${exam.title}" (${exam.subject}) is scheduled for ${new Date(exam.scheduledAt).toLocaleString()}.`,
        type: "ExamSchedule",
        metadata: { examId: exam._id },
      });
    }
    res.status(201).json(exam);
  } catch (e) {
    if (e instanceof TypeError) return res.status(400).json({ message: e.message });
    next(e);
  }
});

router.post("/from-approved-paper/:paperId", allowRoles("Admin"), async (req, res, next) => {
  try {
    const paper = await ExamPaperSubmission.findById(req.params.paperId)
      .populate("subject", "name code")
      .populate({
        path: "course",
        select: "name code department",
        populate: { path: "department", select: "name" },
      });
    if (!paper) return res.status(404).json({ message: "Paper submission not found" });
    if (paper.status !== "Approved")
      return res.status(409).json({ message: "Only an approved teacher paper can be scheduled" });
    if (await Exam.exists({ paperSubmission: paper._id })) {
      return res.status(409).json({ message: "This approved paper has already been scheduled" });
    }
    const { scheduledAt, assignedStudents = [], autoAssignEligible = false } = req.body;
    if (!scheduledAt || !Number.isFinite(new Date(scheduledAt).getTime())) {
      return res.status(400).json({ message: "A valid scheduled date and time is required" });
    }

    const activeAlloc = await FacultyAssignment.exists({
      teacher: paper.teacher,
      subject: paper.subject?._id || paper.subject,
      course: paper.course?._id || paper.course,
      semester: paper.semester,
      section: paper.section || "A",
      active: true,
    });
    if (!activeAlloc) {
      return res
        .status(409)
        .json({ message: "No active faculty allocation links this teacher to the subject/section." });
    }

    const conflicts = await detectCohortScheduleConflicts({
      scheduledAt,
      durationMinutes: paper.durationMinutes,
      course: paper.course?._id || paper.course,
      semester: paper.semester,
      section: paper.section,
    });
    if (conflicts.length > 0) {
      return res.status(409).json({
        message: `Schedule conflict with ${conflicts[0].title} for Sem ${paper.semester} Sec ${paper.section}.`,
        conflicts,
      });
    }

    const deptName = paper.course?.department?.name || req.user.department;
    let finalStudents = [];
    if (Array.isArray(assignedStudents) && assignedStudents.length) {
      finalStudents = (
        await User.find({ _id: { $in: assignedStudents }, role: "Student", active: true })
          .select("_id")
          .lean()
      ).map((s) => s._id);
    } else if (autoAssignEligible) {
      finalStudents = (
        await findEligibleStudentsQuery({
          course: paper.course?._id || paper.course,
          department: deptName,
          semester: paper.semester,
          section: paper.section,
        })
      ).map((s) => s._id);
    }

    const exam = await Exam.create({
      title: paper.examTitle,
      subject: paper.subject?.name || paper.examTitle,
      subjectCode: paper.subject?.code || "",
      scheduledAt: new Date(scheduledAt),
      durationMinutes: paper.durationMinutes,
      maxMarks: paper.maxMarks,
      status: "Scheduled",
      createdBy: req.user._id,
      department: deptName,
      course: paper.course?._id || paper.course,
      semester: paper.semester,
      section: paper.section,
      assignedTeacher: paper.teacher,
      assignedStudents: finalStudents,
      paperSubmission: paper._id,
      questionPaperText: paper.paperText,
      questionPaperUrl: paper.attachmentUrl,
      instructions: paper.instructions,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "EXAM_SCHEDULED_FROM_PAPER",
        resourceType: "Exam",
        resourceId: exam._id,
        after: { paperId: paper._id, assignedCount: finalStudents.length },
      },
      req
    );
    await notifyUser({
      recipient: paper.teacher,
      title: "Examination Scheduled from Approved Paper",
      message: `Your approved paper "${paper.examTitle}" has been scheduled for ${new Date(scheduledAt).toLocaleString()}.`,
      type: "ExamSchedule",
      metadata: { examId: exam._id },
    });
    if (finalStudents.length) {
      await notifyMany(finalStudents, {
        title: "New Examination Scheduled",
        message: `"${exam.title}" (${exam.subject}) is scheduled for ${new Date(exam.scheduledAt).toLocaleString()}.`,
        type: "ExamSchedule",
        metadata: { examId: exam._id },
      });
    }
    res.status(201).json(exam);
  } catch (e) {
    if (e instanceof TypeError) return res.status(400).json({ message: e.message });
    next(e);
  }
});

router.patch("/:id/reschedule", allowRoles("Admin"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.id);
    if (!exam) return res.status(404).json({ message: "Exam not found" });
    if (["Completed", "Published"].includes(exam.status)) {
      return res.status(409).json({ message: "Completed or published examinations cannot be rescheduled." });
    }
    const { scheduledAt, durationMinutes = exam.durationMinutes, reason = "" } = req.body;
    if (!scheduledAt || !Number.isFinite(new Date(scheduledAt).getTime())) {
      return res.status(400).json({ message: "Valid new scheduled date and time is required." });
    }
    const conflicts = await detectCohortScheduleConflicts({
      scheduledAt,
      durationMinutes,
      course: exam.course,
      semester: exam.semester,
      section: exam.section,
      excludeExamId: exam._id,
    });
    if (conflicts.length > 0) {
      return res.status(409).json({ message: `Schedule conflict with ${conflicts[0].title}.`, conflicts });
    }

    const before = { scheduledAt: exam.scheduledAt, durationMinutes: exam.durationMinutes };
    exam.scheduledAt = new Date(scheduledAt);
    exam.durationMinutes = Number(durationMinutes);
    await exam.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "EXAM_RESCHEDULED",
        resourceType: "Exam",
        resourceId: exam._id,
        before,
        after: { scheduledAt: exam.scheduledAt, durationMinutes: exam.durationMinutes },
        reason,
      },
      req
    );
    const recipients = [
      ...(exam.assignedStudents || []),
      ...(exam.assignedTeacher ? [exam.assignedTeacher] : []),
    ];
    if (recipients.length) {
      await notifyMany(recipients, {
        title: "Examination Rescheduled",
        message: `"${exam.title}" has been rescheduled to ${new Date(exam.scheduledAt).toLocaleString()}${reason ? ` (${reason})` : ""}.`,
        type: "ExamRescheduled",
        metadata: { examId: exam._id },
      });
    }
    res.json(exam);
  } catch (e) {
    if (e instanceof TypeError) return res.status(400).json({ message: e.message });
    next(e);
  }
});

router.patch("/:id/status", allowRoles("Admin"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.id);
    if (!exam) return res.status(404).json({ message: "Exam not found" });
    if (!canTransitionExam(exam.status, req.body.status)) {
      return res
        .status(409)
        .json({ message: `Invalid exam lifecycle transition: ${exam.status} → ${req.body.status}` });
    }
    const prevStatus = exam.status;
    exam.status = req.body.status;
    await exam.save();
    await recordAudit(
      {
        actorId: req.user._id,
        action: "EXAM_STATUS_UPDATED",
        resourceType: "Exam",
        resourceId: exam._id,
        before: { status: prevStatus },
        after: { status: exam.status },
      },
      req
    );
    res.json(exam);
  } catch (e) {
    next(e);
  }
});

export default router;

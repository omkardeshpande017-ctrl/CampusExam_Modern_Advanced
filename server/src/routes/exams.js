import { Router } from "express";
import Exam from "../models/Exam.js";
import ExamPaperSubmission from "../models/ExamPaperSubmission.js";
import Question from "../models/Question.js";
import User from "../models/User.js";
import FacultyAssignment from "../models/FacultyAssignment.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { canTransitionExam } from "../utils/exam-operations.js";
import { isStudentEligibleForExam } from "../utils/exam-access.js";
import { recordAudit } from "../services/audit.service.js";
import { notifyMany, notifyUser } from "../services/notification.service.js";
import {
  detectCohortScheduleConflicts,
  evaluateStudentEligibility,
  findEligibleStudentsQuery,
  formatExamResponse,
  resolveAssignedStudents,
  resolveCourseObjectId,
} from "../services/exam.service.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "Student") {
      filter.status = { $in: ["Scheduled", "Active", "Completed", "Published"] };
    }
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
    res.json(await evaluateStudentEligibility(req.user, exam));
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

    const finalStudents = await resolveAssignedStudents({
      assignedStudents,
      autoAssignEligible,
      course: resolvedCourse,
      department,
      semester,
      section,
    });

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
    if (paper.status !== "Approved") {
      return res.status(409).json({ message: "Only an approved teacher paper can be scheduled" });
    }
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
    const finalStudents = await resolveAssignedStudents({
      assignedStudents,
      autoAssignEligible,
      course: paper.course?._id || paper.course,
      department: deptName,
      semester: paper.semester,
      section: paper.section,
    });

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

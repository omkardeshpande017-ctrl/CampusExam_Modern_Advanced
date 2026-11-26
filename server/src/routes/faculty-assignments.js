import { Router } from "express";
import FacultyAssignment from "../models/FacultyAssignment.js";
import User from "../models/User.js";
import Subject from "../models/Subject.js";
import Department from "../models/Department.js";
import Course from "../models/Course.js";
import ExamPaperSubmission from "../models/ExamPaperSubmission.js";
import ExamAttempt from "../models/ExamAttempt.js";
import Exam from "../models/Exam.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { recordAudit } from "../services/audit.service.js";
import { notifyUser } from "../services/notification.service.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const filter = req.query.includeInactive === "true" ? {} : { active: true };
    if (req.user.role === "Teacher") {
      filter.teacher = req.user._id;
    } else if (req.user.role === "HOD") {
      const dept = await Department.findOne({
        name: { $regex: String(req.user.department || "^$"), $options: "i" },
      }).lean();
      const courses = dept ? await Course.find({ department: dept._id }).select("_id").lean() : [];
      filter.course = { $in: courses.map((c) => c._id) };
    } else if (!["Admin", "HOD"].includes(req.user.role)) {
      return res.status(403).json({ message: "Faculty assignments are not available for this role" });
    }
    const items = await FacultyAssignment.find(filter)
      .populate("teacher", "name email department")
      .populate({
        path: "subject",
        select: "name code maxMarks passMarks course semester",
        populate: { path: "course", select: "name code" },
      })
      .populate({
        path: "course",
        select: "name code department",
        populate: { path: "department", select: "name code" },
      })
      .populate("assignedBy", "name")
      .sort({ active: -1, academicYear: -1, semester: 1 })
      .lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.get("/workload", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const teacherFilter = { role: "Teacher", active: true };
    const courseFilter = {};
    if (req.user.role === "HOD" && req.user.department) {
      teacherFilter.department = req.user.department;
      const dept = await Department.findOne({ name: { $regex: req.user.department, $options: "i" } }).lean();
      if (dept) courseFilter.department = dept._id;
    }

    const courses = await Course.find(courseFilter).select("_id").lean();
    const courseIds = courses.map((c) => c._id);

    const [teachers, assignments, papers, exams] = await Promise.all([
      User.find(teacherFilter).select("name email department").sort({ name: 1 }).lean(),
      FacultyAssignment.find({
        active: true,
        ...(req.user.role === "HOD" ? { course: { $in: courseIds } } : {}),
      })
        .populate("subject", "name code credits")
        .populate("course", "name code")
        .lean(),
      ExamPaperSubmission.find(req.user.role === "HOD" ? { course: { $in: courseIds } } : {})
        .select("teacher status")
        .lean(),
      Exam.find(req.user.role === "HOD" && req.user.department ? { department: req.user.department } : {})
        .select("_id assignedTeacher")
        .lean(),
    ]);

    const examIds = exams.map((e) => e._id);
    const pendingEvalAttempts = await ExamAttempt.find({ exam: { $in: examIds }, status: "Submitted" })
      .select("exam")
      .lean();
    const pendingByExam = new Map();
    for (const a of pendingEvalAttempts) {
      const k = String(a.exam);
      pendingByExam.set(k, (pendingByExam.get(k) || 0) + 1);
    }

    const workload = teachers.map((t) => {
      const tid = String(t._id);
      const tAssigns = assignments.filter((a) => String(a.teacher) === tid);
      const tPapers = papers.filter((p) => String(p.teacher) === tid);
      const tExams = exams.filter((e) => String(e.assignedTeacher) === tid);
      const pendingScripts = tExams.reduce((s, e) => s + (pendingByExam.get(String(e._id)) || 0), 0);

      return {
        teacher: t,
        assignedSubjectsCount: tAssigns.length,
        totalCredits: tAssigns.reduce((s, a) => s + Number(a.subject?.credits || 0), 0),
        subjects: tAssigns.map((a) => ({
          id: a._id,
          code: a.subject?.code,
          name: a.subject?.name,
          course: a.course?.code,
          semester: a.semester,
          section: a.section,
          academicYear: a.academicYear,
        })),
        papersSubmitted: tPapers.length,
        papersApproved: tPapers.filter((p) => p.status === "Approved").length,
        assignedExams: tExams.length,
        pendingEvaluationScripts: pendingScripts,
      };
    });

    res.json(workload);
  } catch (e) {
    next(e);
  }
});

router.post("/", allowRoles("Admin"), async (req, res, next) => {
  try {
    const { teacher, subject, course, semester, section = "A", academicYear } = req.body;
    if (!teacher || !subject || !course || !semester || !academicYear?.trim()) {
      return res
        .status(400)
        .json({ message: "Teacher, subject, course, semester and academic year are required" });
    }
    if (!/^\d{4}-\d{2,4}$/.test(academicYear.trim())) {
      return res.status(400).json({ message: "Academic year must follow YYYY-YY format (e.g. 2026-27)." });
    }
    const [person, sub, courseDoc] = await Promise.all([
      User.findOne({ _id: teacher, role: "Teacher", active: true }),
      Subject.findById(subject),
      Course.findById(course).populate("department", "name"),
    ]);
    if (!person) return res.status(400).json({ message: "Select an active teacher account" });
    if (!sub) return res.status(400).json({ message: "Subject not found" });
    if (!courseDoc) return res.status(400).json({ message: "Course not found" });
    if (String(sub.course) !== String(course) || Number(sub.semester) !== Number(semester)) {
      return res.status(400).json({ message: "Subject does not match the selected course and semester" });
    }
    if (
      person.department &&
      courseDoc.department?.name &&
      !courseDoc.department.name.toLowerCase().includes(person.department.toLowerCase()) &&
      !person.department.toLowerCase().includes(courseDoc.department.name.toLowerCase())
    ) {
      return res.status(400).json({
        message: `Teacher department (${person.department}) does not match course department (${courseDoc.department.name}).`,
      });
    }

    const item = await FacultyAssignment.create({
      teacher,
      subject,
      course,
      semester: Number(semester),
      section: String(section || "A")
        .trim()
        .toUpperCase(),
      academicYear: academicYear.trim(),
      assignedBy: req.user._id,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "FACULTY_ALLOCATED",
        resourceType: "FacultyAssignment",
        resourceId: item._id,
        after: { teacher, subject: sub.code, semester, section, academicYear },
      },
      req
    );
    await notifyUser({
      recipient: person._id,
      title: "New Subject Allocation",
      message: `You have been assigned ${sub.code} · ${sub.name} (Sem ${semester} / Sec ${section}, ${academicYear.trim()}).`,
      type: "FacultyAssignment",
      metadata: { assignmentId: item._id, subjectId: sub._id },
    });
    res.status(201).json(
      await item.populate([
        { path: "teacher", select: "name email" },
        { path: "subject", select: "name code" },
        { path: "course", select: "name code" },
      ])
    );
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({
        message: "This subject is already assigned to this teacher for the selected section and year",
      });
    next(e);
  }
});

router.patch("/:id", allowRoles("Admin"), async (req, res, next) => {
  try {
    const allowed = ["section", "academicYear", "active"];
    const update = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    if (update.section) update.section = String(update.section).trim().toUpperCase();
    const item = await FacultyAssignment.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    )
      .populate("teacher", "name email")
      .populate("subject", "name code")
      .populate("course", "name code");
    if (!item) return res.status(404).json({ message: "Assignment not found" });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "FACULTY_ALLOCATION_UPDATED",
        resourceType: "FacultyAssignment",
        resourceId: item._id,
        after: update,
      },
      req
    );
    res.json(item);
  } catch (e) {
    next(e);
  }
});

router.patch("/:id/deactivate", allowRoles("Admin"), async (req, res, next) => {
  try {
    const item = await FacultyAssignment.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
    if (!item) return res.status(404).json({ message: "Assignment not found" });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "FACULTY_ALLOCATION_DEACTIVATED",
        resourceType: "FacultyAssignment",
        resourceId: item._id,
      },
      req
    );
    res.json(item);
  } catch (e) {
    next(e);
  }
});

export default router;

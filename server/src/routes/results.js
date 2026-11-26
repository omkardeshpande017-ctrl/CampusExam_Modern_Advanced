import { Router } from "express";
import Result from "../models/Result.js";
import Exam from "../models/Exam.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { calculateGrade } from "../utils/exam-operations.js";
import { canAccessExamForEvaluation, filterExamsAccessibleByUser } from "../utils/exam-access.js";
import { recordAudit } from "../services/audit.service.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "Student") {
      filter.student = req.user._id;
      filter.status = { $in: ["Published", "Revised"] };
    }

    const items = await Result.find(filter)
      .populate("student", "name email department")
      .populate(
        "exam",
        "title subject subjectCode scheduledAt department assignedTeacher createdBy paperSubmission"
      )
      .populate("approvedBy", "name role")
      .populate("publishedBy", "name role")
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean();

    let visible = items;
    if (req.user.role === "HOD" && req.user.department) {
      visible = items.filter(
        (r) =>
          !r.exam?.department ||
          String(r.exam.department).toLowerCase() === String(req.user.department).toLowerCase()
      );
    } else if (req.user.role === "Teacher") {
      const uniqueExams = [];
      const seenExamIds = new Set();
      for (const item of items) {
        if (item.exam?._id && !seenExamIds.has(String(item.exam._id))) {
          seenExamIds.add(String(item.exam._id));
          uniqueExams.push(item.exam);
        }
      }
      const accessibleExams = await filterExamsAccessibleByUser(req.user, uniqueExams);
      const allowedExamIds = new Set(accessibleExams.map((e) => String(e._id)));
      visible = items.filter((item) => item.exam?._id && allowedExamIds.has(String(item.exam._id)));
    }

    if (req.user.role === "Student") {
      visible = visible.map((r) => ({
        ...r,
        questionWiseMarks: r.showQuestionWiseMarks === false ? [] : r.questionWiseMarks || [],
      }));
    }

    res.json(visible);
  } catch (e) {
    next(e);
  }
});

router.post("/", allowRoles("Admin", "Teacher"), async (req, res, next) => {
  try {
    const { student, exam, subject, marksObtained, maxMarks } = req.body;
    if (
      !student ||
      !exam ||
      !subject ||
      !Number.isFinite(marksObtained) ||
      !Number.isFinite(maxMarks) ||
      maxMarks <= 0 ||
      marksObtained < 0 ||
      marksObtained > maxMarks
    ) {
      return res
        .status(400)
        .json({ message: "Provide valid student, exam, subject and marks within the maximum" });
    }
    const grade = calculateGrade(marksObtained, maxMarks);
    res.status(201).json(
      await Result.create({
        student,
        exam,
        subject,
        marksObtained,
        maxMarks,
        percentage: grade.percentage,
        grade: grade.grade,
        resultStatus: grade.passed ? "Pass" : "Fail",
      })
    );
  } catch (e) {
    next(e);
  }
});

router.patch("/:id/approve", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const result = await Result.findById(req.params.id).populate("exam");
    if (!result) return res.status(404).json({ message: "Result record not found" });
    if (
      req.user.role === "HOD" &&
      req.user.department &&
      result.exam?.department &&
      result.exam.department !== req.user.department
    ) {
      return res.status(403).json({ message: "Result belongs to another department." });
    }
    if (["Published", "Revised"].includes(result.status)) {
      return res.status(409).json({ message: "Result is already published." });
    }
    const now = new Date();
    result.status = "Approved";
    result.approvedBy = req.user._id;
    result.approvedAt = now;
    result.publicationHistory = [
      ...(result.publicationHistory || []),
      {
        action: "approved",
        actor: req.user._id,
        note: String(req.body?.note || "Approved for publication").slice(0, 300),
        timestamp: now,
      },
    ];
    await result.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "RESULT_APPROVED",
        resourceType: "Result",
        resourceId: result._id,
        after: { status: "Approved" },
      },
      req
    );
    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/publish", allowRoles("Admin", "HOD", "Teacher"), async (req, res, next) => {
  try {
    const result = await Result.findById(req.params.id).populate("exam");
    if (!result) return res.status(404).json({ message: "Result record not found" });
    if (req.user.role === "Teacher" && !(await canAccessExamForEvaluation(req.user, result.exam))) {
      return res
        .status(403)
        .json({ message: "You are not authorized to publish results for this examination." });
    }
    if (
      req.user.role === "HOD" &&
      req.user.department &&
      result.exam?.department &&
      result.exam.department !== req.user.department
    ) {
      return res.status(403).json({ message: "Result belongs to another department." });
    }

    const now = new Date();
    const isRevision = result.version > 1 || result.status === "Revised";
    result.status = isRevision ? "Revised" : "Published";
    result.publishedBy = req.user._id;
    result.publishedAt = now;
    if (typeof req.body?.showQuestionWiseMarks === "boolean") {
      result.showQuestionWiseMarks = req.body.showQuestionWiseMarks;
    }
    result.publicationHistory = [
      ...(result.publicationHistory || []),
      {
        action: "published",
        actor: req.user._id,
        note: String(req.body?.note || "Published to student").slice(0, 300),
        timestamp: now,
      },
    ];
    await result.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "RESULT_PUBLISHED",
        resourceType: "Result",
        resourceId: result._id,
        after: { status: result.status, marksObtained: result.marksObtained, maxMarks: result.maxMarks },
      },
      req
    );
    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/exam/:examId/publish", allowRoles("Admin", "HOD", "Teacher"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.examId);
    if (!exam) return res.status(404).json({ message: "Exam not found" });
    if (req.user.role === "Teacher" && !(await canAccessExamForEvaluation(req.user, exam))) {
      return res
        .status(403)
        .json({ message: "You are not authorized to publish results for this examination." });
    }

    const drafts = await Result.find({ exam: exam._id, status: { $in: ["Draft", "Approved"] } });
    const now = new Date();
    for (const r of drafts) {
      r.status = r.version > 1 ? "Revised" : "Published";
      r.publishedBy = req.user._id;
      r.publishedAt = now;
      r.publicationHistory = [
        ...(r.publicationHistory || []),
        { action: "published", actor: req.user._id, note: "Bulk exam result publication", timestamp: now },
      ];
      await r.save();
    }
    if (drafts.length > 0 && ["Scheduled", "Active", "Submitted", "Completed"].includes(exam.status)) {
      exam.status = "Published";
      await exam.save();
    }

    await recordAudit(
      {
        actorId: req.user._id,
        action: "EXAM_RESULTS_PUBLISHED",
        resourceType: "Exam",
        resourceId: exam._id,
        after: { publishedCount: drafts.length },
      },
      req
    );
    res.json({ publishedCount: drafts.length, publishedAt: now.toISOString() });
  } catch (e) {
    next(e);
  }
});

export default router;

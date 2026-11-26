import { Router } from "express";
import crypto from "node:crypto";
import Exam from "../models/Exam.js";
import Question from "../models/Question.js";
import ExamAttempt from "../models/ExamAttempt.js";
import Answer from "../models/Answer.js";
import TabletAnswerSheet from "../models/TabletAnswerSheet.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { isStudentEligibleForExam } from "../utils/exam-access.js";
import { recordAudit } from "../services/audit.service.js";

const router = Router();
router.use(requireAuth, allowRoles("Student"));

function sanitizeAttemptExam(examDoc) {
  if (!examDoc) return null;
  const hasSubmission = Boolean(examDoc.paperSubmission);
  const approved = examDoc.paperSubmission?.status === "Approved";
  return {
    ...examDoc,
    questionPaperText: hasSubmission
      ? approved
        ? examDoc.paperSubmission.paperText
        : ""
      : examDoc.questionPaperText || "",
    questionPaperUrl: hasSubmission
      ? approved
        ? examDoc.paperSubmission.attachmentUrl
        : ""
      : examDoc.questionPaperUrl || "",
    paperInstructions: hasSubmission
      ? approved
        ? examDoc.paperSubmission.instructions
        : ""
      : examDoc.instructions || "",
    maxMarks: hasSubmission ? (approved ? examDoc.paperSubmission.maxMarks : null) : null,
    examType: examDoc.paperSubmission?.examType || "",
  };
}

router.get("/my", async (req, res, next) => {
  try {
    const attempts = await ExamAttempt.find({ student: req.user._id })
      .populate({
        path: "exam",
        select: "title subject scheduledAt durationMinutes status department section semester",
      })
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
    const attemptIds = attempts.map((a) => a._id);
    const sheets = await TabletAnswerSheet.find({ attempt: { $in: attemptIds } })
      .select("attempt revision lastSavedAt lastSyncedAt submittedAt pages.pageNumber")
      .lean();
    const sheetMap = new Map(sheets.map((s) => [String(s.attempt), s]));
    res.json({
      serverTime: new Date().toISOString(),
      attempts: attempts.map((a) => {
        const sh = sheetMap.get(String(a._id));
        return {
          ...a,
          pageCount: sh?.pages?.length || 0,
          sheetRevision: sh?.revision || 0,
          lastSavedAt: sh?.lastSavedAt || null,
          lastSyncedAt: sh?.lastSyncedAt || null,
        };
      }),
    });
  } catch (e) {
    next(e);
  }
});

router.post("/exam/:examId/start", async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.examId)
      .populate({
        path: "paperSubmission",
        select: "examTitle examType paperText attachmentUrl instructions status maxMarks durationMinutes",
      })
      .populate({ path: "course", select: "name code" });
    if (!exam) return res.status(404).json({ message: "Exam not found" });

    if (!isStudentEligibleForExam(req.user, exam)) {
      return res.status(403).json({ message: "You are not assigned to this examination." });
    }

    const now = new Date();
    const existing = await ExamAttempt.findOne({
      exam: exam._id,
      student: req.user._id,
      status: { $in: ["In Progress", "Submitted", "Evaluated"] },
    });

    if (existing) {
      if (existing.status === "In Progress") {
        const obj = existing.toObject();
        return res.status(200).json({
          attempt: { ...obj, exam: sanitizeAttemptExam(exam.toObject()) },
          resumed: true,
          serverTime: now.toISOString(),
        });
      }
      return res.status(409).json({
        message: "This examination attempt has already been submitted.",
        attemptId: existing._id,
        status: existing.status,
        receipt: existing.submissionReceipt,
        submittedAt: existing.submittedAt,
      });
    }

    if (
      !["Scheduled", "Active"].includes(exam.status) ||
      (exam.scheduledAt && now < new Date(exam.scheduledAt))
    ) {
      return res.status(409).json({ message: "Exam is not available now" });
    }

    const scheduledEnd = new Date(
      new Date(exam.scheduledAt).getTime() + Number(exam.durationMinutes || 60) * 60000
    );
    if (now.getTime() > scheduledEnd.getTime()) {
      return res.status(409).json({ message: "The scheduled examination window has ended" });
    }

    const deadlineAt = scheduledEnd;
    const attempt = await ExamAttempt.create({
      exam: exam._id,
      student: req.user._id,
      deadlineAt,
      submissionReceipt: crypto.randomUUID(),
    });

    await recordAudit(
      {
        actorId: req.user._id,
        action: "EXAM_STARTED",
        resourceType: "ExamAttempt",
        resourceId: attempt._id,
        after: { exam: exam._id, deadlineAt: attempt.deadlineAt },
      },
      req
    );

    const obj = attempt.toObject();
    res.status(201).json({
      attempt: { ...obj, exam: sanitizeAttemptExam(exam.toObject()) },
      resumed: false,
      serverTime: now.toISOString(),
    });
  } catch (e) {
    next(e);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({ _id: req.params.id, student: req.user._id })
      .populate({
        path: "exam",
        populate: [
          {
            path: "paperSubmission",
            select: "examTitle examType paperText attachmentUrl instructions status maxMarks durationMinutes",
          },
          { path: "course", select: "name code" },
        ],
      })
      .lean();
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });
    const now = Date.now();
    const remainingSeconds = Math.max(0, Math.floor((new Date(attempt.deadlineAt).getTime() - now) / 1000));
    res.json({
      attempt: { ...attempt, exam: sanitizeAttemptExam(attempt.exam) },
      serverTime: new Date(now).toISOString(),
      remainingSeconds,
    });
  } catch (e) {
    next(e);
  }
});

router.get("/:id/questions", async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({ _id: req.params.id, student: req.user._id });
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });
    const questions = await Question.find({ exam: attempt.exam })
      .select("-answerKey")
      .sort({ position: 1, createdAt: 1 })
      .lean();
    res.json(questions);
  } catch (e) {
    next(e);
  }
});

router.put("/:id/answers", async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({
      _id: req.params.id,
      student: req.user._id,
      status: "In Progress",
    });
    if (!attempt) return res.status(404).json({ message: "Active attempt not found" });
    if (Date.now() > new Date(attempt.deadlineAt).getTime()) {
      return res.status(409).json({ message: "Attempt deadline has passed" });
    }
    const answers = Array.isArray(req.body.answers) ? req.body.answers : [];
    const allowedQuestions = new Set(
      (await Question.find({ exam: attempt.exam }).select("_id").lean()).map((q) => String(q._id))
    );
    for (const answer of answers) {
      if (!allowedQuestions.has(String(answer.questionId))) {
        return res.status(400).json({ message: "Answer contains a question outside this exam" });
      }
      await Answer.findOneAndUpdate(
        { attempt: attempt._id, question: answer.questionId },
        { $set: { response: answer.response, savedAt: new Date() }, $inc: { autosaveVersion: 1 } },
        { upsert: true, new: true, runValidators: true }
      );
    }
    res.json({ saved: answers.length, savedAt: new Date() });
  } catch (e) {
    next(e);
  }
});

router.post("/:id/submit", async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({
      _id: req.params.id,
      student: req.user._id,
      status: "In Progress",
    });
    if (!attempt) return res.status(404).json({ message: "Active attempt not found" });
    if (Date.now() > new Date(attempt.deadlineAt).getTime()) {
      return res.status(409).json({ message: "The examination deadline has passed" });
    }
    attempt.status = "Submitted";
    attempt.submittedAt = new Date();
    await attempt.save();
    res.json({
      message: "Attempt submitted",
      receipt: attempt.submissionReceipt,
      submittedAt: attempt.submittedAt,
    });
  } catch (e) {
    next(e);
  }
});

export default router;

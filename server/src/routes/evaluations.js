import { Router } from "express";
import ExamAttempt from "../models/ExamAttempt.js";
import Exam from "../models/Exam.js";
import Question from "../models/Question.js";
import TabletAnswerSheet from "../models/TabletAnswerSheet.js";
import Evaluation from "../models/Evaluation.js";
import Result from "../models/Result.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { canAccessExamForEvaluation } from "../utils/exam-access.js";
import { formatPageForClient } from "./tablet-sheets.js";
import { recordAudit } from "../services/audit.service.js";
import {
  buildEvaluationDashboard,
  computeServerEvaluationTotals,
  sanitizeAnnotations,
  sanitizeQuestionMarks,
  sanitizeStructuredFeedback,
  saveEvaluationTransaction,
} from "../services/evaluation.service.js";

const router = Router();
router.use(requireAuth, allowRoles("Teacher", "Admin", "HOD"));

router.get("/dashboard", async (req, res, next) => {
  try {
    res.json(await buildEvaluationDashboard(req.user));
  } catch (e) {
    next(e);
  }
});

router.get("/pending", async (req, res, next) => {
  try {
    const attempts = await ExamAttempt.find({ status: { $in: ["Submitted", "Evaluated"] } })
      .populate("student", "name email department")
      .populate({
        path: "exam",
        populate: [
          {
            path: "paperSubmission",
            select: "teacher examTitle examType maxMarks status subject",
            populate: { path: "subject", select: "name code" },
          },
        ],
      })
      .sort({ submittedAt: -1, updatedAt: -1 })
      .limit(300)
      .lean();

    const authorized = [];
    for (const attempt of attempts) {
      if (!attempt.exam) continue;
      if (await canAccessExamForEvaluation(req.user, attempt.exam)) authorized.push(attempt);
    }

    const attemptIds = authorized.map((a) => a._id);
    const examIds = [...new Set(authorized.map((a) => String(a.exam._id)))];
    const [sheets, evals, results] = await Promise.all([
      TabletAnswerSheet.find({ attempt: { $in: attemptIds } })
        .select("attempt revision pages.pageNumber pages.questionLabel lastSavedAt submittedAt")
        .lean(),
      Evaluation.find({ attempt: { $in: attemptIds } })
        .select(
          "attempt status locked revision totalAwarded maxMarks percentage grade resultStatus annotations evaluatedAt updatedAt"
        )
        .lean(),
      Result.find({ exam: { $in: examIds } })
        .select("exam student status version publishedAt")
        .sort({ version: -1 })
        .lean(),
    ]);
    const sheetMap = new Map(sheets.map((s) => [String(s.attempt), s]));
    const evalMap = new Map(evals.map((ev) => [String(ev.attempt), ev]));
    const resultMap = new Map();
    for (const r of results) {
      const key = `${r.exam}:${r.student}`;
      if (!resultMap.has(key)) resultMap.set(key, r);
    }

    res.json(
      authorized.map((a) => {
        const sh = sheetMap.get(String(a._id));
        const ev = evalMap.get(String(a._id));
        const resRec = resultMap.get(`${a.exam._id}:${a.student?._id}`);
        const examMaxMarks = a.exam?.paperSubmission?.maxMarks || a.exam?.maxMarks || ev?.maxMarks || 100;
        return {
          _id: a._id,
          attemptId: a._id,
          status: a.status,
          submittedAt: a.submittedAt,
          autoSubmitted: a.autoSubmitted,
          submissionReceipt: a.submissionReceipt,
          student: {
            ...a.student,
            studentCode: a.student?._id ? String(a.student._id).slice(-8).toUpperCase() : "",
          },
          exam: {
            _id: a.exam._id,
            title: a.exam.title,
            subject: a.exam.subject,
            subjectCode: a.exam.subjectCode || a.exam.paperSubmission?.subject?.code || "",
            scheduledAt: a.exam.scheduledAt,
            durationMinutes: a.exam.durationMinutes,
            department: a.exam.department,
            maxMarks: examMaxMarks,
            examType: a.exam.paperSubmission?.examType || "",
          },
          pageCount: sh?.pages?.length || 0,
          sheetRevision: sh?.revision || 0,
          evaluation: ev
            ? { ...ev, annotationCount: ev.annotations?.length || 0, annotations: undefined }
            : null,
          result: resRec || null,
        };
      })
    );
  } catch (e) {
    next(e);
  }
});

router.get("/attempt/:attemptId", async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findById(req.params.attemptId)
      .populate("student", "name email department")
      .lean();
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });

    const exam = await Exam.findById(attempt.exam)
      .populate({
        path: "paperSubmission",
        select: "teacher examTitle examType maxMarks instructions paperText attachmentUrl status subject",
        populate: { path: "subject", select: "name code" },
      })
      .lean();
    if (!exam) return res.status(404).json({ message: "Exam not found" });

    if (!(await canAccessExamForEvaluation(req.user, exam))) {
      return res.status(403).json({ message: "You are not authorized to evaluate this answer sheet." });
    }
    if (!["Submitted", "Evaluated"].includes(attempt.status)) {
      return res
        .status(409)
        .json({ message: "This answer script has not been finalized for evaluation yet." });
    }

    const [questions, sheet, evaluation, result] = await Promise.all([
      Question.find({ exam: exam._id }).select("-answerKey").sort({ position: 1, createdAt: 1 }).lean(),
      TabletAnswerSheet.findOne({ attempt: attempt._id }).lean(),
      Evaluation.findOne({ attempt: attempt._id })
        .populate("evaluator", "name email")
        .populate("revisionHistory.evaluator", "name email")
        .lean(),
      Result.findOne({ exam: exam._id, student: attempt.student?._id }).sort({ version: -1 }).lean(),
    ]);

    const formattedSheet = sheet
      ? { ...sheet, pages: (sheet.pages || []).map((p) => formatPageForClient(p, attempt._id)) }
      : { attempt: attempt._id, pages: [], questionStates: [], revision: 0 };

    res.json({
      attempt,
      exam: {
        ...exam,
        subjectCode: exam.subjectCode || exam.paperSubmission?.subject?.code || "",
        maxMarks:
          exam.paperSubmission?.maxMarks ||
          exam.maxMarks ||
          evaluation?.maxMarks ||
          questions.reduce((acc, q) => acc + Number(q.marks || 0), 0) ||
          100,
        questionPaperText: exam.paperSubmission?.paperText || exam.questionPaperText || "",
        paperInstructions: exam.paperSubmission?.instructions || exam.instructions || "",
      },
      questions,
      sheet: formattedSheet,
      evaluation: evaluation || null,
      result: result || null,
      serverTime: new Date().toISOString(),
    });
  } catch (e) {
    next(e);
  }
});

async function handlePersistEvaluation(req, res, next, mode = "draft") {
  try {
    const attempt = await ExamAttempt.findById(req.params.attemptId).populate("student", "name email");
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });
    if (!["Submitted", "Evaluated"].includes(attempt.status)) {
      return res.status(409).json({ message: "Only submitted attempts can be evaluated." });
    }

    const exam = await Exam.findById(attempt.exam).populate({
      path: "paperSubmission",
      select: "teacher maxMarks",
    });
    if (!exam) return res.status(404).json({ message: "Exam not found" });
    if (!(await canAccessExamForEvaluation(req.user, exam))) {
      return res.status(403).json({ message: "You are not authorized to evaluate this answer sheet." });
    }

    const existing = await Evaluation.findOne({ attempt: attempt._id });
    if (existing?.locked && mode !== "re_evaluate") {
      return res.status(409).json({
        message:
          "This evaluation has been finalized and locked. Use controlled re-evaluation to record a revision.",
      });
    }

    const reason = String(req.body.reason || "")
      .trim()
      .slice(0, 500);
    if (mode === "re_evaluate" && reason.length < 5) {
      return res
        .status(400)
        .json({ message: "Provide a clear re-evaluation reason (at least 5 characters)." });
    }

    const examQuestions = await Question.find({ exam: exam._id }).select("_id").lean();
    const allowedQuestionIds = new Set(examQuestions.map((q) => String(q._id)));

    const questionMarks = sanitizeQuestionMarks(req.body.questionMarks, allowedQuestionIds);
    const annotations =
      req.body.annotations !== undefined
        ? sanitizeAnnotations(req.body.annotations)
        : existing?.annotations || [];
    const structuredFeedback =
      req.body.structuredFeedback !== undefined
        ? sanitizeStructuredFeedback(req.body.structuredFeedback)
        : existing?.structuredFeedback || {
            strengths: "",
            improvements: "",
            suggestions: "",
            overallRemarks: "",
          };
    const generalNotes = String(req.body.generalNotes ?? existing?.generalNotes ?? "")
      .trim()
      .slice(0, 4000);

    const examMaxMarks = exam.paperSubmission?.maxMarks || exam.maxMarks;
    const totals = computeServerEvaluationTotals(questionMarks, req.body.maxMarks, examMaxMarks);

    const now = new Date();
    const finalize = mode === "finalize" || mode === "re_evaluate";
    const output = await saveEvaluationTransaction({
      attempt,
      exam,
      evaluatorId: req.user._id,
      existing,
      questionMarks,
      annotations,
      structuredFeedback,
      generalNotes,
      totals,
      mode,
      reason,
      now,
    });

    if (finalize) {
      await recordAudit(
        {
          actorId: req.user._id,
          action: mode === "re_evaluate" ? "EVALUATION_RE_EVALUATED" : "EVALUATION_SUBMITTED",
          resourceType: "Evaluation",
          resourceId: output.evalDoc._id,
          after: {
            attempt: attempt._id,
            revision: output.evalDoc.revision,
            totalAwarded: output.evalDoc.totalAwarded,
            maxMarks: output.evalDoc.maxMarks,
            grade: output.evalDoc.grade,
            reason,
          },
        },
        req
      );
    }

    const populatedEval = await Evaluation.findById(output.evalDoc._id)
      .populate("evaluator", "name email")
      .populate("revisionHistory.evaluator", "name email")
      .lean();

    res.json({
      evaluation: populatedEval,
      result: output.resultDoc,
      attemptStatus: attempt.status,
      savedAt: now.toISOString(),
    });
  } catch (e) {
    if (e instanceof RangeError) return res.status(400).json({ message: e.message });
    next(e);
  }
}

router.put("/attempt/:attemptId", (req, res, next) => handlePersistEvaluation(req, res, next, "draft"));
router.post("/attempt/:attemptId/submit", (req, res, next) =>
  handlePersistEvaluation(req, res, next, "finalize")
);
router.post("/attempt/:attemptId/re-evaluate", (req, res, next) =>
  handlePersistEvaluation(req, res, next, "re_evaluate")
);

export default router;

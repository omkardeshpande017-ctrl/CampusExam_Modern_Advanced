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
import { calculateGrade } from "../utils/exam-operations.js";
import { recordAudit } from "../services/audit.service.js";
import { runWithOptionalTransaction } from "../utils/db-transaction.js";

const router = Router();
router.use(requireAuth, allowRoles("Teacher", "Admin", "HOD"));

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function sanitizeQuestionMarks(rawMarks, allowedQuestionIds) {
  if (!Array.isArray(rawMarks)) return [];
  const allowedStatuses = ["pending", "evaluated", "unanswered", "recheck"];
  return rawMarks.slice(0, 120).map((item, idx) => {
    const maxMarks = Number(item?.maxMarks ?? 0);
    const awardedMarks = Number(item?.awardedMarks ?? 0);
    if (
      !Number.isFinite(maxMarks) ||
      maxMarks < 0 ||
      !Number.isFinite(awardedMarks) ||
      awardedMarks < 0 ||
      awardedMarks > maxMarks
    ) {
      throw new RangeError(
        `Awarded marks for ${item?.questionLabel || `Q${idx + 1}`} must be between 0 and ${maxMarks}.`
      );
    }
    const qId = item?.questionId ? String(item.questionId) : null;
    if (qId && allowedQuestionIds.size > 0 && !allowedQuestionIds.has(qId)) {
      throw new RangeError(`Question ${item?.questionLabel || qId} does not belong to this examination.`);
    }
    const markedForRecheck = Boolean(item?.markedForRecheck || item?.status === "recheck");
    let status = allowedStatuses.includes(item?.status) ? item.status : "pending";
    if (markedForRecheck) status = "recheck";
    else if (status === "pending" && awardedMarks > 0) status = "evaluated";

    return {
      questionId: qId || null,
      questionKey: String(item?.questionKey || `Q${idx + 1}`).slice(0, 80),
      questionLabel: String(item?.questionLabel || `Question ${idx + 1}`).slice(0, 120),
      section:
        String(item?.section || "General")
          .trim()
          .slice(0, 120) || "General",
      maxMarks: round2(maxMarks),
      awardedMarks: round2(awardedMarks),
      status,
      markedForRecheck,
      note: String(item?.note || "")
        .trim()
        .slice(0, 1500),
    };
  });
}

function sanitizeAnnotations(rawAnnotations) {
  if (!Array.isArray(rawAnnotations)) return [];
  const allowedTypes = [
    "pen",
    "highlighter",
    "text",
    "check",
    "cross",
    "underline",
    "rect",
    "circle",
    "comment",
  ];
  return rawAnnotations.slice(0, 1500).map((ann, idx) => ({
    id: String(ann?.id || `ann-${idx}-${Date.now()}`).slice(0, 80),
    pageNumber: Math.max(1, Math.min(40, Number(ann?.pageNumber || 1))),
    type: allowedTypes.includes(ann?.type) ? ann.type : "pen",
    color: String(ann?.color || "#dc2626").slice(0, 32),
    width: Math.max(0.5, Math.min(60, Number(ann?.width || 2.5))),
    alpha: Math.max(0.05, Math.min(1, Number(ann?.alpha ?? 1))),
    x: round2(ann?.x || 0),
    y: round2(ann?.y || 0),
    w: round2(ann?.w || 0),
    h: round2(ann?.h || 0),
    text: String(ann?.text || "")
      .trim()
      .slice(0, 500),
    points: Array.isArray(ann?.points)
      ? ann.points
          .slice(0, 3000)
          .filter(
            (pt) =>
              Array.isArray(pt) &&
              pt.length >= 2 &&
              Number.isFinite(Number(pt[0])) &&
              Number.isFinite(Number(pt[1]))
          )
          .map((pt) => [round2(pt[0]), round2(pt[1])])
      : [],
    createdAt: ann?.createdAt ? new Date(ann.createdAt) : new Date(),
  }));
}

function sanitizeStructuredFeedback(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  return {
    strengths: String(obj.strengths || "")
      .trim()
      .slice(0, 2000),
    improvements: String(obj.improvements || "")
      .trim()
      .slice(0, 2000),
    suggestions: String(obj.suggestions || "")
      .trim()
      .slice(0, 2000),
    overallRemarks: String(obj.overallRemarks || "")
      .trim()
      .slice(0, 2000),
  };
}

function computeServerEvaluationTotals(questionMarks, requestedMaxMarks, examMaxMarks) {
  const totalAwarded = round2(questionMarks.reduce((s, q) => s + Number(q.awardedMarks || 0), 0));
  const sumQuestionMax = round2(questionMarks.reduce((s, q) => s + Number(q.maxMarks || 0), 0));
  const maxMarks = round2(Number(requestedMaxMarks || examMaxMarks || sumQuestionMax || 100));

  if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
    throw new RangeError("Maximum marks must be a positive number.");
  }
  if (!Number.isFinite(totalAwarded) || totalAwarded < 0 || totalAwarded > maxMarks) {
    throw new RangeError(
      `Calculated total marks (${totalAwarded}) cannot exceed maximum marks (${maxMarks}).`
    );
  }

  const sectionMap = new Map();
  for (const q of questionMarks) {
    const sec = q.section || "General";
    const cur = sectionMap.get(sec) || { section: sec, awardedMarks: 0, maxMarks: 0 };
    cur.awardedMarks = round2(cur.awardedMarks + q.awardedMarks);
    cur.maxMarks = round2(cur.maxMarks + q.maxMarks);
    sectionMap.set(sec, cur);
  }

  const gradeInfo = calculateGrade(totalAwarded, maxMarks);
  return {
    totalAwarded,
    maxMarks,
    sectionMarks: [...sectionMap.values()],
    percentage: gradeInfo.percentage,
    grade: gradeInfo.grade,
    resultStatus: gradeInfo.passed ? "Pass" : "Fail",
  };
}

function buildCombinedFeedbackText(structuredFeedback, generalNotes) {
  const parts = [];
  if (structuredFeedback?.overallRemarks) parts.push(structuredFeedback.overallRemarks);
  if (structuredFeedback?.strengths) parts.push(`Strengths: ${structuredFeedback.strengths}`);
  if (structuredFeedback?.improvements) parts.push(`Improvements: ${structuredFeedback.improvements}`);
  if (structuredFeedback?.suggestions) parts.push(`Suggestions: ${structuredFeedback.suggestions}`);
  if (generalNotes && !parts.includes(generalNotes)) parts.push(generalNotes);
  return parts.join("\n").slice(0, 4000);
}

// Teacher Evaluation Dashboard summary + per-exam breakdown
router.get("/dashboard", async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "HOD" && req.user.department) filter.department = req.user.department;
    const allExams = await Exam.find(filter)
      .populate({
        path: "paperSubmission",
        select: "teacher examTitle examType maxMarks status subject",
        populate: { path: "subject", select: "name code" },
      })
      .sort({ scheduledAt: -1 })
      .limit(200)
      .lean();

    const authorizedExams = [];
    for (const ex of allExams) {
      if (await canAccessExamForEvaluation(req.user, ex)) authorizedExams.push(ex);
    }

    const examIds = authorizedExams.map((e) => e._id);
    const [attempts, evals, results] = await Promise.all([
      ExamAttempt.find({ exam: { $in: examIds }, status: { $in: ["Submitted", "Evaluated"] } })
        .select("exam student status submittedAt")
        .lean(),
      Evaluation.find({ exam: { $in: examIds } })
        .select("exam attempt status locked totalAwarded maxMarks")
        .lean(),
      Result.find({ exam: { $in: examIds } })
        .select("exam student status version")
        .sort({ version: -1 })
        .lean(),
    ]);

    const evalByAttempt = new Map(evals.map((ev) => [String(ev.attempt), ev]));

    let pendingEvaluations = 0;
    let inProgressEvaluations = 0;
    let completedEvaluations = 0;
    let publishedResults = 0;
    let totalAssignedSheets = 0;

    const examCards = authorizedExams.map((exam) => {
      const exAttempts = attempts.filter((a) => String(a.exam) === String(exam._id));
      const exResults = results.filter((r) => String(r.exam) === String(exam._id));
      const latestResultByStudent = new Map();
      for (const r of exResults) {
        if (!latestResultByStudent.has(String(r.student))) latestResultByStudent.set(String(r.student), r);
      }

      let exPending = 0;
      let exInProgress = 0;
      let exCompleted = 0;
      let exPublished = 0;

      for (const att of exAttempts) {
        const ev = evalByAttempt.get(String(att._id));
        const resRec = latestResultByStudent.get(String(att.student));
        if (resRec && ["Published", "Revised"].includes(resRec.status)) {
          exPublished++;
        }
        if (att.status === "Evaluated" || ev?.status === "Completed") {
          exCompleted++;
        } else if (ev?.status === "In Progress") {
          exInProgress++;
        } else {
          exPending++;
        }
      }

      totalAssignedSheets += exAttempts.length;
      pendingEvaluations += exPending;
      inProgressEvaluations += exInProgress;
      completedEvaluations += exCompleted;
      publishedResults += exPublished;

      let evaluationStatus = "Pending";
      if (exAttempts.length === 0) evaluationStatus = "No Submissions";
      else if (exPublished === exAttempts.length && exAttempts.length > 0) evaluationStatus = "Published";
      else if (exCompleted === exAttempts.length) evaluationStatus = "Completed";
      else if (exInProgress > 0 || exCompleted > 0) evaluationStatus = "In Progress";

      return {
        examId: exam._id,
        title: exam.title,
        subject: exam.subject,
        subjectCode: exam.subjectCode || exam.paperSubmission?.subject?.code || "",
        scheduledAt: exam.scheduledAt,
        durationMinutes: exam.durationMinutes,
        maxMarks: exam.paperSubmission?.maxMarks || exam.maxMarks || 100,
        evaluationDeadline: exam.scheduledAt
          ? new Date(new Date(exam.scheduledAt).getTime() + 7 * 86400000).toISOString()
          : null,
        totalStudents: exam.assignedStudents?.length || exAttempts.length,
        submittedCount: exAttempts.length,
        pendingCount: exPending,
        inProgressCount: exInProgress,
        completedCount: exCompleted,
        publishedCount: exPublished,
        evaluationStatus,
      };
    });

    res.json({
      summary: {
        assignedExams: authorizedExams.length,
        pendingEvaluations,
        inProgressEvaluations,
        completedEvaluations,
        publishedResults,
        totalAssignedSheets,
        totalEvaluatedSheets: completedEvaluations,
        remainingEvaluations: pendingEvaluations + inProgressEvaluations,
      },
      exams: examCards,
    });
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
      if (await canAccessExamForEvaluation(req.user, attempt.exam)) {
        authorized.push(attempt);
      }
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
            ? {
                ...ev,
                annotationCount: ev.annotations?.length || 0,
                annotations: undefined,
              }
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

async function persistEvaluation(req, res, next, mode = "draft") {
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

    const prevMap = new Map((existing?.questionMarks || []).map((q) => [q.questionKey, q.awardedMarks]));
    const changedQuestions = questionMarks
      .filter((q) => prevMap.get(q.questionKey) !== q.awardedMarks)
      .map((q) => `${q.questionLabel}: ${prevMap.get(q.questionKey) ?? "—"}→${q.awardedMarks}`);

    const now = new Date();
    const nextRevision = (existing?.revision || 0) + 1;
    const finalize = mode === "finalize" || mode === "re_evaluate";
    const actionName =
      mode === "re_evaluate" ? "re_evaluated" : mode === "finalize" ? "finalized" : "draft_saved";

    const revEntry = {
      revision: nextRevision,
      evaluator: req.user._id,
      action: actionName,
      totalAwarded: totals.totalAwarded,
      maxMarks: totals.maxMarks,
      reason: reason || (finalize ? "Finalized evaluation" : "Autosaved evaluation draft"),
      changedQuestions,
      annotationCount: annotations.length,
      feedbackSummary: (structuredFeedback.overallRemarks || generalNotes || "").slice(0, 200),
      savedAt: now,
    };

    const output = await runWithOptionalTransaction(async (session) => {
      const opt = session ? { session } : {};
      let evalDoc = await Evaluation.findOne({ attempt: attempt._id }, null, opt);
      if (!evalDoc) {
        evalDoc = new Evaluation({
          attempt: attempt._id,
          exam: exam._id,
          student: attempt.student._id,
          evaluator: req.user._id,
        });
      }

      evalDoc.evaluator = req.user._id;
      evalDoc.questionMarks = questionMarks;
      evalDoc.sectionMarks = totals.sectionMarks;
      evalDoc.annotations = annotations;
      evalDoc.totalAwarded = totals.totalAwarded;
      evalDoc.maxMarks = totals.maxMarks;
      evalDoc.percentage = totals.percentage;
      evalDoc.grade = totals.grade;
      evalDoc.resultStatus = totals.resultStatus;
      evalDoc.generalNotes = generalNotes;
      evalDoc.structuredFeedback = structuredFeedback;
      evalDoc.status = finalize ? "Completed" : "In Progress";
      evalDoc.locked = finalize;
      evalDoc.revision = nextRevision;
      if (finalize) evalDoc.evaluatedAt = now;
      evalDoc.revisionHistory = [...(evalDoc.revisionHistory || []), revEntry].slice(-100);
      await evalDoc.save(opt);

      let resultDoc = null;
      if (finalize) {
        attempt.status = "Evaluated";
        await attempt.save(opt);

        const combinedFeedback = buildCombinedFeedbackText(structuredFeedback, generalNotes);
        const qWise = questionMarks.map((q) => ({
          questionLabel: q.questionLabel,
          section: q.section,
          maxMarks: q.maxMarks,
          awardedMarks: q.awardedMarks,
          status: q.status,
          note: q.note,
        }));

        const latestResult = await Result.findOne(
          { student: attempt.student._id, exam: exam._id },
          null,
          opt
        ).sort({ version: -1 });
        if (
          !latestResult ||
          (mode === "re_evaluate" && ["Published", "Revised"].includes(latestResult.status))
        ) {
          const nextVer = latestResult ? latestResult.version + 1 : 1;
          const isRevisedPub = Boolean(
            latestResult && ["Published", "Revised"].includes(latestResult.status)
          );
          resultDoc = new Result({
            student: attempt.student._id,
            exam: exam._id,
            attempt: attempt._id,
            evaluation: evalDoc._id,
            subject: exam.subject,
            marksObtained: totals.totalAwarded,
            maxMarks: totals.maxMarks,
            percentage: totals.percentage,
            grade: totals.grade,
            resultStatus: totals.resultStatus,
            status: isRevisedPub ? "Revised" : "Draft",
            version: nextVer,
            previousVersion: latestResult?._id || undefined,
            publishedAt: isRevisedPub ? now : null,
            publishedBy: isRevisedPub ? req.user._id : null,
            teacherFeedback: combinedFeedback,
            structuredFeedback,
            questionWiseMarks: qWise,
            publicationHistory: [
              {
                action: isRevisedPub ? "revised" : "created",
                actor: req.user._id,
                note: reason || "Created from finalized evaluation",
                timestamp: now,
              },
            ],
          });
          await resultDoc.save(opt);
        } else {
          latestResult.attempt = attempt._id;
          latestResult.evaluation = evalDoc._id;
          latestResult.subject = exam.subject;
          latestResult.marksObtained = totals.totalAwarded;
          latestResult.maxMarks = totals.maxMarks;
          latestResult.percentage = totals.percentage;
          latestResult.grade = totals.grade;
          latestResult.resultStatus = totals.resultStatus;
          latestResult.teacherFeedback = combinedFeedback;
          latestResult.structuredFeedback = structuredFeedback;
          latestResult.questionWiseMarks = qWise;
          latestResult.publicationHistory = [
            ...(latestResult.publicationHistory || []),
            {
              action: mode === "re_evaluate" ? "revised" : "created",
              actor: req.user._id,
              note: reason || "Updated from evaluation",
              timestamp: now,
            },
          ];
          await latestResult.save(opt);
          resultDoc = latestResult;
        }
      }

      return { evalDoc, resultDoc };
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

router.put("/attempt/:attemptId", (req, res, next) => persistEvaluation(req, res, next, "draft"));
router.post("/attempt/:attemptId/submit", (req, res, next) => persistEvaluation(req, res, next, "finalize"));
router.post("/attempt/:attemptId/re-evaluate", (req, res, next) =>
  persistEvaluation(req, res, next, "re_evaluate")
);

export default router;

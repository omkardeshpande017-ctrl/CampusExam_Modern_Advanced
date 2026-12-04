import ExamAttempt from "../models/ExamAttempt.js";
import Exam from "../models/Exam.js";
import Evaluation from "../models/Evaluation.js";
import Result from "../models/Result.js";
import { canAccessExamForEvaluation } from "../utils/exam-access.js";
import { calculateGrade } from "../utils/exam-operations.js";
import { runWithOptionalTransaction } from "../utils/db-transaction.js";

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

/**
 * Validates and normalizes question-wise evaluation marks against exam bounds.
 */
export function sanitizeQuestionMarks(rawMarks, allowedQuestionIds) {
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

/**
 * Normalizes teacher canvas annotations attached to answer booklet pages.
 */
export function sanitizeAnnotations(rawAnnotations) {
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

export function sanitizeStructuredFeedback(raw) {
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

/**
 * Authoritatively recomputes total marks, section breakdown, percentage, grade, and pass/fail status.
 */
export function computeServerEvaluationTotals(questionMarks, requestedMaxMarks, examMaxMarks) {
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

export function buildCombinedFeedbackText(structuredFeedback, generalNotes) {
  const parts = [];
  if (structuredFeedback?.overallRemarks) parts.push(structuredFeedback.overallRemarks);
  if (structuredFeedback?.strengths) parts.push(`Strengths: ${structuredFeedback.strengths}`);
  if (structuredFeedback?.improvements) parts.push(`Improvements: ${structuredFeedback.improvements}`);
  if (structuredFeedback?.suggestions) parts.push(`Suggestions: ${structuredFeedback.suggestions}`);
  if (generalNotes && !parts.includes(generalNotes)) parts.push(generalNotes);
  return parts.join("\n").slice(0, 4000);
}

/**
 * Aggregates teacher/HOD/admin evaluation dashboard summary and per-exam progress cards.
 */
export async function buildEvaluationDashboard(user) {
  const filter = {};
  if (user.role === "HOD" && user.department) filter.department = user.department;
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
    if (await canAccessExamForEvaluation(user, ex)) authorizedExams.push(ex);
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
      if (resRec && ["Published", "Revised"].includes(resRec.status)) exPublished++;
      if (att.status === "Evaluated" || ev?.status === "Completed") exCompleted++;
      else if (ev?.status === "In Progress") exInProgress++;
      else exPending++;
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

  return {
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
  };
}

/**
 * Persists an evaluation draft, final locked evaluation, or controlled re-evaluation revision
 * together with transactional draft/revised Result synchronization.
 */
export async function saveEvaluationTransaction({
  attempt,
  exam,
  evaluatorId,
  existing,
  questionMarks,
  annotations,
  structuredFeedback,
  generalNotes,
  totals,
  mode,
  reason,
  now,
}) {
  const finalize = mode === "finalize" || mode === "re_evaluate";
  const actionName =
    mode === "re_evaluate" ? "re_evaluated" : mode === "finalize" ? "finalized" : "draft_saved";
  const nextRevision = (existing?.revision || 0) + 1;

  const prevMap = new Map((existing?.questionMarks || []).map((q) => [q.questionKey, q.awardedMarks]));
  const changedQuestions = questionMarks
    .filter((q) => prevMap.get(q.questionKey) !== q.awardedMarks)
    .map((q) => `${q.questionLabel}: ${prevMap.get(q.questionKey) ?? "—"}→${q.awardedMarks}`);

  const revEntry = {
    revision: nextRevision,
    evaluator: evaluatorId,
    action: actionName,
    totalAwarded: totals.totalAwarded,
    maxMarks: totals.maxMarks,
    reason: reason || (finalize ? "Finalized evaluation" : "Autosaved evaluation draft"),
    changedQuestions,
    annotationCount: annotations.length,
    feedbackSummary: (structuredFeedback.overallRemarks || generalNotes || "").slice(0, 200),
    savedAt: now,
  };

  return runWithOptionalTransaction(async (session) => {
    const opt = session ? { session } : {};
    let evalDoc = await Evaluation.findOne({ attempt: attempt._id }, null, opt);
    if (!evalDoc) {
      evalDoc = new Evaluation({
        attempt: attempt._id,
        exam: exam._id,
        student: attempt.student._id,
        evaluator: evaluatorId,
      });
    }

    evalDoc.evaluator = evaluatorId;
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
        const isRevisedPub = Boolean(latestResult && ["Published", "Revised"].includes(latestResult.status));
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
          publishedBy: isRevisedPub ? evaluatorId : null,
          teacherFeedback: combinedFeedback,
          structuredFeedback,
          questionWiseMarks: qWise,
          publicationHistory: [
            {
              action: isRevisedPub ? "revised" : "created",
              actor: evaluatorId,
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
            actor: evaluatorId,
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
}

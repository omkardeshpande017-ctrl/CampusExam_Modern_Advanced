import { Router } from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import ExamAttempt from "../models/ExamAttempt.js";
import Exam from "../models/Exam.js";
import TabletAnswerSheet from "../models/TabletAnswerSheet.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { canAccessExamForEvaluation } from "../utils/exam-access.js";
import { readSnapshot } from "../utils/sheet-storage.js";
import { recordAudit } from "../services/audit.service.js";
import {
  AUTOSAVE_DEADLINE_GRACE_MS,
  AUTO_SUBMIT_GRACE_MS,
  applyPageSaveToSheet,
  formatPageForClient,
  pushRevisionEntry,
  removePageFromSheet,
  sanitizeQuestionStates,
  withOptimisticSheetRetry,
} from "../services/tablet-sheet.service.js";

export { formatPageForClient };

const router = Router();
router.use(requireAuth);

router.get("/:attemptId/pages/:pageNumber/image", async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findById(req.params.attemptId).lean();
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });

    if (req.user.role === "Student") {
      if (String(attempt.student) !== String(req.user._id)) {
        return res.status(403).json({ message: "You do not have permission to access this answer sheet." });
      }
    } else {
      const exam = await Exam.findById(attempt.exam)
        .populate({ path: "paperSubmission", select: "teacher subject course semester section" })
        .lean();
      if (!(await canAccessExamForEvaluation(req.user, exam))) {
        return res.status(403).json({ message: "You are not authorized to access this answer sheet." });
      }
    }

    const sheet = await TabletAnswerSheet.findOne({ attempt: attempt._id }).lean();
    const pageNum = Number(req.params.pageNumber);
    const page = sheet?.pages?.find((p) => p.pageNumber === pageNum);
    if (!page || !page.snapshotPath) {
      return res.status(404).json({ message: "Page snapshot not found" });
    }

    const buffer = await readSnapshot(page.snapshotPath);
    if (!buffer) return res.status(404).json({ message: "Page snapshot missing on storage" });
    res.setHeader("Content-Type", page.snapshotMime || "image/webp");
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(buffer);
  } catch (e) {
    next(e);
  }
});

router.get("/:attemptId/review", allowRoles("Teacher", "Admin", "HOD"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findById(req.params.attemptId)
      .populate("student", "name email department")
      .lean();
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });
    if (!["Submitted", "Evaluated"].includes(attempt.status)) {
      return res.status(409).json({ message: "Only finalized submitted answer sheets can be reviewed." });
    }

    const exam = await Exam.findById(attempt.exam)
      .populate({
        path: "paperSubmission",
        select: "teacher examTitle examType maxMarks instructions paperText status",
      })
      .lean();
    if (!exam) return res.status(404).json({ message: "Exam not found" });

    if (!(await canAccessExamForEvaluation(req.user, exam))) {
      return res.status(403).json({ message: "You are not authorized to access this answer sheet." });
    }

    const sheet = await TabletAnswerSheet.findOne({ attempt: attempt._id }).lean();
    const formattedSheet = sheet
      ? {
          ...sheet,
          pages: (sheet.pages || []).map((p) => formatPageForClient(p, attempt._id)),
        }
      : {
          attempt: attempt._id,
          student: attempt.student?._id,
          revision: 0,
          pages: [],
          questionStates: [],
          lastSavedAt: null,
        };

    res.json({ attempt, exam, sheet: formattedSheet });
  } catch (e) {
    next(e);
  }
});

router.get("/:attemptId/revisions", async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findById(req.params.attemptId).lean();
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });

    if (req.user.role === "Student") {
      if (String(attempt.student) !== String(req.user._id)) {
        return res.status(403).json({ message: "Access denied" });
      }
    } else {
      const exam = await Exam.findById(attempt.exam).lean();
      if (!(await canAccessExamForEvaluation(req.user, exam))) {
        return res.status(403).json({ message: "Access denied" });
      }
    }

    const sheet = await TabletAnswerSheet.findOne({ attempt: attempt._id })
      .select("revision lastSavedAt lastSyncedAt revisionHistory")
      .lean();
    res.json({
      attemptId: attempt._id,
      revision: sheet?.revision || 0,
      lastSavedAt: sheet?.lastSavedAt || null,
      lastSyncedAt: sheet?.lastSyncedAt || null,
      revisionHistory: sheet?.revisionHistory || [],
    });
  } catch (e) {
    next(e);
  }
});

router.get("/:attemptId/status", allowRoles("Student"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({ _id: req.params.attemptId, student: req.user._id }).lean();
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });
    const sheet = await TabletAnswerSheet.findOne({ attempt: attempt._id })
      .select(
        "revision lastSavedAt lastSyncedAt submittedAt pages.pageId pages.pageNumber pages.revision pages.lastSavedAt"
      )
      .lean();
    res.json({
      attemptId: attempt._id,
      status: attempt.status,
      revision: sheet?.revision || 0,
      pageCount: sheet?.pages?.length || 0,
      pageRevisions: (sheet?.pages || []).map((p) => ({
        pageId: p.pageId,
        pageNumber: p.pageNumber,
        revision: p.revision,
        lastSavedAt: p.lastSavedAt,
      })),
      lastSavedAt: sheet?.lastSavedAt || null,
      lastSyncedAt: sheet?.lastSyncedAt || null,
      submittedAt: attempt.submittedAt || sheet?.submittedAt || null,
      deadlineAt: attempt.deadlineAt,
      serverTime: new Date().toISOString(),
    });
  } catch (e) {
    next(e);
  }
});

router.get("/:attemptId", allowRoles("Student"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({ _id: req.params.attemptId, student: req.user._id }).lean();
    if (!attempt) return res.status(404).json({ message: "Attempt not found" });
    const sheet = await TabletAnswerSheet.findOne({ attempt: attempt._id }).lean();
    const pages = (sheet?.pages || []).map((p) => formatPageForClient(p, attempt._id));
    res.json({
      attempt: attempt._id,
      student: req.user._id,
      revision: sheet?.revision || 0,
      pages,
      questionStates: sheet?.questionStates || [],
      lastSavedAt: sheet?.lastSavedAt || null,
      lastSyncedAt: sheet?.lastSyncedAt || null,
      attemptStatus: attempt.status,
      deadlineAt: attempt.deadlineAt,
      submittedAt: attempt.submittedAt,
      submissionReceipt: attempt.submissionReceipt,
      serverTime: new Date().toISOString(),
    });
  } catch (e) {
    next(e);
  }
});

router.put("/:attemptId/page", allowRoles("Student"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({ _id: req.params.attemptId, student: req.user._id });
    if (!attempt) return res.status(404).json({ message: "Active attempt not found" });
    if (attempt.status !== "In Progress") {
      return res
        .status(409)
        .json({ message: "This examination has already been submitted and cannot be edited." });
    }
    if (Date.now() > new Date(attempt.deadlineAt).getTime() + AUTOSAVE_DEADLINE_GRACE_MS) {
      return res.status(409).json({ message: "Exam time has ended" });
    }

    const result = await withOptimisticSheetRetry(attempt, (sheet) =>
      applyPageSaveToSheet(sheet, attempt, req.body, "save")
    );
    res.status(result.status).json(result.body);
  } catch (e) {
    next(e);
  }
});

router.post("/:attemptId/sync", allowRoles("Student"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({ _id: req.params.attemptId, student: req.user._id });
    if (!attempt) return res.status(404).json({ message: "Active attempt not found" });
    if (attempt.status !== "In Progress") {
      return res
        .status(409)
        .json({ message: "This examination has already been submitted and cannot be modified." });
    }
    if (Date.now() > new Date(attempt.deadlineAt).getTime() + AUTOSAVE_DEADLINE_GRACE_MS) {
      return res.status(409).json({ message: "Exam time has ended" });
    }

    const operations = Array.isArray(req.body?.operations) ? req.body.operations.slice(0, 100) : [];
    const results = [];

    for (const op of operations) {
      const opType = op?.opType || "save_page";
      if (opType === "save_page") {
        const outcome = await withOptimisticSheetRetry(attempt, (sheet) =>
          applyPageSaveToSheet(sheet, attempt, op.payload || op, "sync")
        );
        results.push({
          opId: op.id || op.opId || null,
          idempotencyKey: op.idempotencyKey || op.payload?.idempotencyKey || "",
          opType,
          pageNumber: op.payload?.pageNumber ?? op.pageNumber,
          pageId: outcome.body?.pageId || op.payload?.pageId || "",
          status:
            outcome.status === 409
              ? "conflict"
              : outcome.status >= 400
                ? "error"
                : outcome.body?.deduplicated
                  ? "deduplicated"
                  : "synced",
          ...outcome.body,
        });
      } else if (opType === "delete_page") {
        const targetPage = Number(op.pageNumber ?? op.payload?.pageNumber);
        const idemp = op.idempotencyKey || "";
        const outcome = await withOptimisticSheetRetry(attempt, async (sheet) => {
          if (idemp && (sheet.processedKeys || []).includes(idemp)) {
            return { status: 200, skipSave: true, body: { deleted: true, deduplicated: true } };
          }
          removePageFromSheet(sheet, targetPage, idemp, { removeSnapshot: false });
          return {
            status: 200,
            body: { deleted: true, pageCount: sheet.pages.length, sheetRevision: sheet.revision },
          };
        });
        results.push({
          opId: op.id || null,
          opType,
          pageNumber: targetPage,
          status: "synced",
          ...outcome.body,
        });
      } else if (opType === "save_meta") {
        const outcome = await withOptimisticSheetRetry(attempt, async (sheet) => {
          const qs = sanitizeQuestionStates(op.payload?.questionStates ?? op.questionStates);
          if (qs) sheet.questionStates = qs;
          sheet.revision = (sheet.revision || 0) + 1;
          sheet.lastSyncedAt = new Date();
          return { status: 200, body: { saved: true, sheetRevision: sheet.revision } };
        });
        results.push({ opId: op.id || null, opType, status: "synced", ...outcome.body });
      }
    }

    const latestSheet = await TabletAnswerSheet.findOne({ attempt: attempt._id }).lean();
    res.json({
      results,
      syncedCount: results.filter((r) => r.status === "synced" || r.status === "deduplicated").length,
      conflictCount: results.filter((r) => r.status === "conflict").length,
      sheetRevision: latestSheet?.revision || 0,
      lastSavedAt: latestSheet?.lastSavedAt || null,
      lastSyncedAt: latestSheet?.lastSyncedAt || new Date().toISOString(),
      pages: (latestSheet?.pages || []).map((p) => formatPageForClient(p, attempt._id)),
      questionStates: latestSheet?.questionStates || [],
      serverTime: new Date().toISOString(),
    });
  } catch (e) {
    next(e);
  }
});

router.put("/:attemptId/meta", allowRoles("Student"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({
      _id: req.params.attemptId,
      student: req.user._id,
      status: "In Progress",
    });
    if (!attempt) return res.status(404).json({ message: "Active attempt not found" });
    if (Date.now() > new Date(attempt.deadlineAt).getTime() + AUTOSAVE_DEADLINE_GRACE_MS) {
      return res.status(409).json({ message: "Exam time has ended" });
    }

    const questionStates = sanitizeQuestionStates(req.body.questionStates);
    const pageUpdates = Array.isArray(req.body.pageAssignments) ? req.body.pageAssignments : [];

    const outcome = await withOptimisticSheetRetry(attempt, async (sheet) => {
      const now = new Date();
      if (questionStates) sheet.questionStates = questionStates;
      for (const upd of pageUpdates) {
        const p = sheet.pages.find(
          (pg) => (upd.pageId && pg.pageId === upd.pageId) || pg.pageNumber === Number(upd.pageNumber)
        );
        if (p) {
          p.questionId =
            upd.questionId && mongoose.Types.ObjectId.isValid(upd.questionId) ? upd.questionId : null;
          p.questionLabel =
            typeof upd.questionLabel === "string" ? upd.questionLabel.trim().slice(0, 60) : p.questionLabel;
          p.revision = (p.revision || 1) + 1;
          p.lastModifiedAt = now;
          p.lastSavedAt = now;
          p.updatedAt = now;
        }
      }
      sheet.exam = attempt.exam;
      sheet.revision = (sheet.revision || 0) + 1;
      sheet.lastSavedAt = now;
      sheet.lastSyncedAt = now;
      pushRevisionEntry(sheet, { sheetRevision: sheet.revision, action: "meta", savedAt: now });
      return {
        body: {
          saved: true,
          sheetRevision: sheet.revision,
          lastSavedAt: sheet.lastSavedAt,
          lastSyncedAt: sheet.lastSyncedAt,
          questionStates: sheet.questionStates,
          serverTime: now.toISOString(),
        },
      };
    });

    res.json(outcome.body);
  } catch (e) {
    next(e);
  }
});

router.delete("/:attemptId/page/:pageNumber", allowRoles("Student"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({
      _id: req.params.attemptId,
      student: req.user._id,
      status: "In Progress",
    });
    if (!attempt) return res.status(404).json({ message: "Active attempt not found" });
    if (Date.now() > new Date(attempt.deadlineAt).getTime()) {
      return res.status(409).json({ message: "Exam time has ended" });
    }

    const targetPage = Number(req.params.pageNumber);
    if (!Number.isInteger(targetPage) || targetPage < 1 || targetPage > 40) {
      return res.status(400).json({ message: "Invalid page number" });
    }

    const outcome = await withOptimisticSheetRetry(attempt, async (sheet) => {
      if (!sheet.pages.length) {
        return {
          status: 200,
          skipSave: true,
          body: { deleted: true, pageCount: 0, lastSavedAt: new Date() },
        };
      }
      if (sheet.pages.length <= 1 && sheet.pages.some((p) => p.pageNumber === targetPage)) {
        return {
          status: 400,
          skipSave: true,
          body: { message: "At least one answer page must remain in the booklet." },
        };
      }

      const { now } = removePageFromSheet(sheet, targetPage, "", { removeSnapshot: true });

      return {
        status: 200,
        body: {
          deleted: true,
          pageCount: sheet.pages.length,
          sheetRevision: sheet.revision,
          lastSavedAt: sheet.lastSavedAt,
          lastSyncedAt: sheet.lastSyncedAt,
          questionStates: sheet.questionStates,
          serverTime: now.toISOString(),
        },
      };
    });

    res.status(outcome.status).json(outcome.body);
  } catch (e) {
    next(e);
  }
});

router.post("/:attemptId/submit", allowRoles("Student"), async (req, res, next) => {
  try {
    const attempt = await ExamAttempt.findOne({ _id: req.params.attemptId, student: req.user._id });
    if (!attempt) return res.status(404).json({ message: "Active attempt not found" });

    const idempotencyKey =
      typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey.trim().slice(0, 128) : "";

    if (attempt.status !== "In Progress") {
      const existingSheet = await TabletAnswerSheet.findOne({ attempt: attempt._id }).lean();
      if (idempotencyKey && existingSheet?.submissionIdempotencyKey === idempotencyKey) {
        return res.json({
          submitted: true,
          deduplicated: true,
          autoSubmitted: attempt.autoSubmitted,
          receipt: attempt.submissionReceipt,
          submittedAt: attempt.submittedAt,
          pageCount: existingSheet.pages?.length || 0,
          sheetRevision: existingSheet.revision || 0,
        });
      }
      return res.status(409).json({
        message: "This examination has already been submitted.",
        receipt: attempt.submissionReceipt,
        submittedAt: attempt.submittedAt,
      });
    }

    const autoSubmitted = Boolean(req.body?.autoSubmitted);
    const nowMs = Date.now();
    const deadlineMs = new Date(attempt.deadlineAt).getTime();

    if (!autoSubmitted && nowMs > deadlineMs + AUTO_SUBMIT_GRACE_MS) {
      return res.status(409).json({ message: "The examination deadline has passed" });
    }

    let sheet = await TabletAnswerSheet.findOne({ attempt: attempt._id });
    if (!autoSubmitted && (!sheet || !sheet.pages.length)) {
      return res.status(400).json({ message: "Save at least one answer-sheet page before submission" });
    }

    if (!sheet) {
      sheet = new TabletAnswerSheet({
        attempt: attempt._id,
        exam: attempt.exam,
        student: req.user._id,
        pages: [],
      });
    }

    const questionStates = sanitizeQuestionStates(req.body?.questionStates);
    if (questionStates && nowMs <= deadlineMs + AUTOSAVE_DEADLINE_GRACE_MS) {
      sheet.questionStates = questionStates;
    }

    const effectiveSubmittedAt = nowMs > deadlineMs ? new Date(deadlineMs) : new Date(nowMs);
    const wasAuto = autoSubmitted || nowMs > deadlineMs;
    sheet.exam = attempt.exam;
    sheet.submittedAt = effectiveSubmittedAt;
    sheet.autoSubmitted = wasAuto;
    sheet.submissionIdempotencyKey = idempotencyKey || crypto.randomUUID();
    sheet.revision = (sheet.revision || 0) + 1;
    sheet.lastSyncedAt = effectiveSubmittedAt;
    pushRevisionEntry(sheet, {
      sheetRevision: sheet.revision,
      action: "submit",
      idempotencyKey: sheet.submissionIdempotencyKey,
      savedAt: effectiveSubmittedAt,
    });
    await sheet.save();

    attempt.status = "Submitted";
    attempt.submittedAt = effectiveSubmittedAt;
    attempt.autoSubmitted = wasAuto;
    await attempt.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: wasAuto ? "EXAM_AUTO_SUBMITTED" : "EXAM_SUBMITTED",
        resourceType: "ExamAttempt",
        resourceId: attempt._id,
        after: {
          exam: attempt.exam,
          pageCount: sheet.pages.length,
          sheetRevision: sheet.revision,
          receipt: attempt.submissionReceipt,
          autoSubmitted: wasAuto,
        },
      },
      req
    );

    res.json({
      submitted: true,
      autoSubmitted: wasAuto,
      receipt: attempt.submissionReceipt,
      submittedAt: sheet.submittedAt,
      pageCount: sheet.pages.length,
      sheetRevision: sheet.revision,
    });
  } catch (e) {
    next(e);
  }
});

export default router;

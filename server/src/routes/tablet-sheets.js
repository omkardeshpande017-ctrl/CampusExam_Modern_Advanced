import { Router } from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import ExamAttempt from "../models/ExamAttempt.js";
import Exam from "../models/Exam.js";
import TabletAnswerSheet from "../models/TabletAnswerSheet.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { canAccessExamForEvaluation } from "../utils/exam-access.js";
import {
  savePageSnapshotToDisk,
  readSnapshotFromDisk,
  removeSnapshotFromDisk,
} from "../utils/sheet-storage.js";
import { recordAudit } from "../services/audit.service.js";

const router = Router();
router.use(requireAuth);

const AUTOSAVE_DEADLINE_GRACE_MS = 15000;
const AUTO_SUBMIT_GRACE_MS = 120000;
const MAX_PROCESSED_KEYS = 60;
const MAX_REVISION_HISTORY = 150;

function roundNum(n, decimals = 1) {
  const f = 10 ** decimals;
  return Math.round(Number(n) * f) / f;
}

function sanitizeStrokes(rawStrokes) {
  if (!Array.isArray(rawStrokes)) return [];
  return rawStrokes.slice(0, 5000).map((s, idx) => {
    const tool = ["pen", "pencil", "highlighter", "eraser"].includes(s?.tool) ? s.tool : "pen";
    const color = typeof s?.color === "string" ? s.color.slice(0, 32) : "#1e3a8a";
    const width = Math.max(0.5, Math.min(80, Number(s?.width || 2.8)));
    const alpha = Math.max(0.05, Math.min(1, Number(s?.alpha ?? 1)));
    const points = Array.isArray(s?.points)
      ? s.points
          .slice(0, 6000)
          .filter(
            (pt) =>
              Array.isArray(pt) &&
              pt.length >= 2 &&
              Number.isFinite(Number(pt[0])) &&
              Number.isFinite(Number(pt[1]))
          )
          .map((pt) => [roundNum(pt[0], 1), roundNum(pt[1], 1), roundNum(pt[2] ?? 0.5, 3)])
      : [];
    return {
      id: String(s?.id || `s-${idx}-${Date.now()}`).slice(0, 80),
      tool,
      color,
      width: roundNum(width, 2),
      alpha: roundNum(alpha, 2),
      points,
    };
  });
}

function sanitizeQuestionStates(rawStates) {
  if (!Array.isArray(rawStates)) return undefined;
  const allowedStatuses = [
    "not_visited",
    "visited",
    "partially_answered",
    "answered",
    "review",
    "unanswered",
  ];
  return rawStates.slice(0, 120).map((qs, idx) => ({
    questionKey: String(qs?.questionKey || `Q${idx + 1}`).slice(0, 80),
    questionNumber:
      Number.isInteger(Number(qs?.questionNumber)) && Number(qs.questionNumber) >= 1
        ? Number(qs.questionNumber)
        : idx + 1,
    questionLabel: String(qs?.questionLabel || `Q${idx + 1}`).slice(0, 60),
    status: allowedStatuses.includes(qs?.status) ? qs.status : "not_visited",
    visited: Boolean(qs?.visited),
    markedForReview: Boolean(qs?.markedForReview),
    strokeCount: Math.max(0, Number(qs?.strokeCount || 0)),
    linkedPages: Array.isArray(qs?.linkedPages)
      ? [...new Set(qs.linkedPages.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 40))].sort(
          (a, b) => a - b
        )
      : [],
    updatedAt: new Date(),
  }));
}

export function formatPageForClient(page, attemptId) {
  const obj = typeof page?.toObject === "function" ? page.toObject() : page;
  return {
    pageId: obj.pageId,
    pageNumber: obj.pageNumber,
    questionId: obj.questionId || null,
    questionLabel: obj.questionLabel || "",
    strokes: Array.isArray(obj.strokes) ? obj.strokes : [],
    strokeCount: obj.strokeCount ?? (Array.isArray(obj.strokes) ? obj.strokes.length : 0),
    dimensions: obj.dimensions || { width: 900, height: 1240 },
    canvasMeta: obj.canvasMeta || {},
    hasInk: Boolean(obj.hasInk || (obj.strokes && obj.strokes.length > 0)),
    contentHash: obj.contentHash || "",
    revision: obj.revision || 1,
    storageMode: obj.storageMode || "vector_strokes",
    snapshotUrl: obj.snapshotPath
      ? `/api/tablet-sheets/${attemptId}/pages/${obj.pageNumber}/image?rev=${obj.revision || 1}`
      : "",
    lastModifiedAt: obj.lastModifiedAt || obj.updatedAt,
    lastSavedAt: obj.lastSavedAt || obj.updatedAt,
    updatedAt: obj.updatedAt,
  };
}

function pushProcessedKey(sheet, key) {
  if (!key) return;
  const list = (sheet.processedKeys || []).filter((k) => k !== key);
  list.push(key);
  sheet.processedKeys = list.slice(-MAX_PROCESSED_KEYS);
}

function pushRevisionEntry(sheet, entry) {
  const list = [...(sheet.revisionHistory || []), entry];
  sheet.revisionHistory = list.slice(-MAX_REVISION_HISTORY);
}

async function withOptimisticSheetRetry(attempt, fn, maxAttempts = 5) {
  for (let i = 0; i < maxAttempts; i++) {
    let sheet = await TabletAnswerSheet.findOne({ attempt: attempt._id, student: attempt.student });
    if (!sheet) {
      sheet = new TabletAnswerSheet({
        attempt: attempt._id,
        exam: attempt.exam,
        student: attempt.student,
        revision: 0,
        pages: [],
        questionStates: [],
      });
    }
    const outcome = await fn(sheet);
    if (outcome?.skipSave) return outcome;
    try {
      await sheet.save();
      return outcome;
    } catch (err) {
      const isConflict = err?.name === "VersionError" || err?.code === 11000;
      if (isConflict && i < maxAttempts - 1) {
        continue;
      }
      throw err;
    }
  }
  throw Object.assign(new Error("Concurrent update conflict. Please retry."), { status: 409 });
}

async function applyPageSaveToSheet(sheet, attempt, body, actionLabel = "save") {
  const now = new Date();
  const pageNumber = Number(body.pageNumber);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 40) {
    return { status: 400, skipSave: true, body: { message: "Page number must be between 1 and 40" } };
  }

  const idempotencyKey =
    typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim().slice(0, 128) : "";
  const pageId = typeof body.pageId === "string" && body.pageId.trim() ? body.pageId.trim().slice(0, 80) : "";

  if (idempotencyKey && (sheet.processedKeys || []).includes(idempotencyKey)) {
    const existing = sheet.pages.find((p) => (pageId && p.pageId === pageId) || p.pageNumber === pageNumber);
    return {
      status: 200,
      skipSave: true,
      body: {
        saved: true,
        deduplicated: true,
        pageId: existing?.pageId || pageId,
        pageNumber,
        revision: existing?.revision || 1,
        sheetRevision: sheet.revision || 0,
        lastSavedAt: sheet.lastSavedAt,
        lastSyncedAt: sheet.lastSyncedAt,
        pageCount: sheet.pages.length,
        questionStates: sheet.questionStates,
        serverTime: now.toISOString(),
      },
    };
  }

  const hasStrokesPayload = Array.isArray(body.strokes);
  const strokes = hasStrokesPayload ? sanitizeStrokes(body.strokes) : null;
  const hasImagePayload = typeof body.imageData === "string" && body.imageData.length > 0;
  if (!hasStrokesPayload && !hasImagePayload) {
    return {
      status: 400,
      skipSave: true,
      body: { message: "Provide handwriting strokes or page snapshot image data." },
    };
  }

  const questionId =
    body.questionId && mongoose.Types.ObjectId.isValid(body.questionId) ? body.questionId : null;
  const questionLabel = typeof body.questionLabel === "string" ? body.questionLabel.trim().slice(0, 60) : "";
  const contentHash = typeof body.contentHash === "string" ? body.contentHash.slice(0, 128) : "";
  const hasInk = Boolean(body.hasInk || (strokes && strokes.length > 0));
  const dimensions = {
    width: Number(body.dimensions?.width) || 900,
    height: Number(body.dimensions?.height) || 1240,
  };
  const canvasMeta = body.canvasMeta && typeof body.canvasMeta === "object" ? body.canvasMeta : {};
  const clientModifiedAt =
    body.clientModifiedAt && Number.isFinite(new Date(body.clientModifiedAt).getTime())
      ? new Date(body.clientModifiedAt)
      : now;

  // Match existing page by stable pageId first, then pageNumber
  let existingIdx = pageId ? sheet.pages.findIndex((p) => p.pageId === pageId) : -1;
  if (existingIdx < 0) existingIdx = sheet.pages.findIndex((p) => p.pageNumber === pageNumber);
  const existingPage = existingIdx >= 0 ? sheet.pages[existingIdx] : null;

  const baseRevision =
    body.baseRevision !== undefined && body.baseRevision !== null ? Number(body.baseRevision) : undefined;
  if (Number.isFinite(baseRevision) && existingPage && baseRevision < existingPage.revision) {
    if (
      contentHash &&
      existingPage.contentHash === contentHash &&
      existingPage.questionLabel === questionLabel
    ) {
      return {
        status: 200,
        skipSave: true,
        body: {
          saved: true,
          deduplicated: true,
          pageId: existingPage.pageId,
          pageNumber: existingPage.pageNumber,
          revision: existingPage.revision,
          sheetRevision: sheet.revision,
          lastSavedAt: sheet.lastSavedAt,
          lastSyncedAt: sheet.lastSyncedAt,
          pageCount: sheet.pages.length,
          questionStates: sheet.questionStates,
          serverTime: now.toISOString(),
        },
      };
    }
    return {
      status: 409,
      skipSave: true,
      body: {
        code: "REVISION_CONFLICT",
        message: "A newer revision of this answer page exists on the server.",
        serverRevision: existingPage.revision,
        sheetRevision: sheet.revision,
        serverPage: formatPageForClient(existingPage, attempt._id),
        serverTime: now.toISOString(),
      },
    };
  }

  // Deduplicate identical untouched page content when baseRevision matches or wasn't incremented
  if (
    existingPage &&
    contentHash &&
    existingPage.contentHash === contentHash &&
    existingPage.questionLabel === questionLabel &&
    String(existingPage.questionId || "") === String(questionId || "")
  ) {
    const qs = sanitizeQuestionStates(body.questionStates);
    if (qs) sheet.questionStates = qs;
    if (idempotencyKey) pushProcessedKey(sheet, idempotencyKey);
    sheet.lastSyncedAt = now;
    return {
      status: 200,
      body: {
        saved: true,
        deduplicated: true,
        pageId: existingPage.pageId,
        pageNumber: existingPage.pageNumber,
        revision: existingPage.revision,
        sheetRevision: sheet.revision,
        lastSavedAt: sheet.lastSavedAt,
        lastSyncedAt: sheet.lastSyncedAt,
        pageCount: sheet.pages.length,
        questionStates: sheet.questionStates,
        serverTime: now.toISOString(),
      },
    };
  }

  const nextPageRev = existingPage ? existingPage.revision + 1 : 1;
  const resolvedPageId = existingPage?.pageId || pageId || crypto.randomUUID();
  let snapshotInfo = null;
  if (hasImagePayload) {
    snapshotInfo = await savePageSnapshotToDisk({
      attemptId: attempt._id,
      pageNumber,
      revision: nextPageRev,
      imageData: body.imageData,
    });
    if (existingPage?.snapshotPath) {
      await removeSnapshotFromDisk(existingPage.snapshotPath);
    }
  }

  const nextPage = {
    pageId: resolvedPageId,
    pageNumber,
    questionId,
    questionLabel,
    strokes: strokes ?? existingPage?.strokes ?? [],
    strokeCount: strokes ? strokes.length : (existingPage?.strokeCount ?? 0),
    dimensions,
    canvasMeta,
    hasInk,
    contentHash,
    revision: nextPageRev,
    idempotencyKey,
    snapshotPath: snapshotInfo ? snapshotInfo.snapshotPath : existingPage?.snapshotPath || "",
    snapshotMime: snapshotInfo ? snapshotInfo.snapshotMime : existingPage?.snapshotMime || "",
    storageMode: strokes ? "vector_strokes" : snapshotInfo ? "object_storage" : "inline_snapshot",
    lastModifiedAt: clientModifiedAt,
    lastSavedAt: now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    sheet.pages[existingIdx] = nextPage;
  } else {
    sheet.pages.push(nextPage);
  }

  // Deduplicate by pageNumber and sort sequentially
  const dedup = new Map();
  for (const p of sheet.pages) dedup.set(p.pageNumber, p);
  sheet.pages = [...dedup.values()].sort((a, b) => a.pageNumber - b.pageNumber);

  const qs = sanitizeQuestionStates(body.questionStates);
  if (qs) sheet.questionStates = qs;

  sheet.exam = attempt.exam;
  sheet.revision = (sheet.revision || 0) + 1;
  sheet.lastSavedAt = now;
  sheet.lastSyncedAt = now;
  pushProcessedKey(sheet, idempotencyKey);
  pushRevisionEntry(sheet, {
    sheetRevision: sheet.revision,
    pageId: resolvedPageId,
    pageNumber,
    pageRevision: nextPageRev,
    questionLabel,
    strokeCount: nextPage.strokeCount,
    action: actionLabel,
    idempotencyKey,
    savedAt: now,
  });

  return {
    status: 200,
    body: {
      saved: true,
      pageId: resolvedPageId,
      pageNumber,
      revision: nextPageRev,
      sheetRevision: sheet.revision,
      snapshotUrl: nextPage.snapshotPath
        ? `/api/tablet-sheets/${attempt._id}/pages/${pageNumber}/image?rev=${nextPageRev}`
        : "",
      lastSavedAt: sheet.lastSavedAt,
      lastSyncedAt: sheet.lastSyncedAt,
      pageCount: sheet.pages.length,
      questionStates: sheet.questionStates,
      serverTime: now.toISOString(),
    },
  };
}

// Authenticated page image streaming (for student owner or authorized teacher/admin/HOD)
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

    const buffer = await readSnapshotFromDisk(page.snapshotPath);
    if (!buffer) return res.status(404).json({ message: "Page snapshot missing on storage" });
    res.setHeader("Content-Type", page.snapshotMime || "image/webp");
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(buffer);
  } catch (e) {
    next(e);
  }
});

// Teacher / Admin / HOD review endpoint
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

// Revision history endpoint (student owner or authorized evaluator)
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

// Student: lightweight save/sync status check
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

// Student: retrieve full answer sheet for active or submitted attempt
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

// Student: save single answer page with optimistic concurrency & idempotency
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

// Student: batch synchronize ordered offline pending queue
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
    let latestSheet = null;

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
        const outcome = await withOptimisticSheetRetry(attempt, async (sheet) => {
          const idemp = op.idempotencyKey || "";
          if (idemp && (sheet.processedKeys || []).includes(idemp)) {
            return { status: 200, skipSave: true, body: { deleted: true, deduplicated: true } };
          }
          const filtered = sheet.pages
            .filter((p) => p.pageNumber !== targetPage)
            .sort((a, b) => a.pageNumber - b.pageNumber)
            .map((p, idx) => ({ ...p.toObject(), pageNumber: idx + 1 }));
          sheet.pages = filtered;
          sheet.revision = (sheet.revision || 0) + 1;
          sheet.lastSavedAt = new Date();
          sheet.lastSyncedAt = new Date();
          pushProcessedKey(sheet, idemp);
          pushRevisionEntry(sheet, {
            sheetRevision: sheet.revision,
            pageNumber: targetPage,
            action: "delete",
            idempotencyKey: idemp,
            savedAt: new Date(),
          });
          return {
            status: 200,
            body: { deleted: true, pageCount: filtered.length, sheetRevision: sheet.revision },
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

    latestSheet = await TabletAnswerSheet.findOne({ attempt: attempt._id }).lean();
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
      pushRevisionEntry(sheet, {
        sheetRevision: sheet.revision,
        action: "meta",
        savedAt: now,
      });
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
      if (!sheet.pages.length)
        return {
          status: 200,
          skipSave: true,
          body: { deleted: true, pageCount: 0, lastSavedAt: new Date() },
        };
      if (sheet.pages.length <= 1 && sheet.pages.some((p) => p.pageNumber === targetPage)) {
        return {
          status: 400,
          skipSave: true,
          body: { message: "At least one answer page must remain in the booklet." },
        };
      }

      const removed = sheet.pages.find((p) => p.pageNumber === targetPage);
      if (removed?.snapshotPath) await removeSnapshotFromDisk(removed.snapshotPath);

      const filtered = sheet.pages
        .filter((p) => p.pageNumber !== targetPage)
        .sort((a, b) => a.pageNumber - b.pageNumber)
        .map((p, idx) => ({ ...p.toObject(), pageNumber: idx + 1 }));

      sheet.pages = filtered;
      sheet.questionStates = (sheet.questionStates || []).map((qs) => ({
        ...qs.toObject(),
        linkedPages: (qs.linkedPages || [])
          .filter((n) => n !== targetPage)
          .map((n) => (n > targetPage ? n - 1 : n)),
      }));
      const now = new Date();
      sheet.revision = (sheet.revision || 0) + 1;
      sheet.lastSavedAt = now;
      sheet.lastSyncedAt = now;
      pushRevisionEntry(sheet, {
        sheetRevision: sheet.revision,
        pageId: removed?.pageId || "",
        pageNumber: targetPage,
        action: "delete",
        savedAt: now,
      });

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

// Idempotent final submission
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

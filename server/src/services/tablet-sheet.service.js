import crypto from "node:crypto";
import mongoose from "mongoose";
import TabletAnswerSheet from "../models/TabletAnswerSheet.js";
import { savePageSnapshot, removeSnapshot } from "../utils/sheet-storage.js";

export const AUTOSAVE_DEADLINE_GRACE_MS = 15000;
export const AUTO_SUBMIT_GRACE_MS = 120000;
const MAX_PROCESSED_KEYS = 60;
const MAX_REVISION_HISTORY = 150;

function roundNum(n, decimals = 1) {
  const f = 10 ** decimals;
  return Math.round(Number(n) * f) / f;
}

/**
 * Normalizes raw client strokes into bounded vector strokes safe for persistence.
 */
export function sanitizeStrokes(rawStrokes) {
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

/**
 * Normalizes per-question status flags and linked page numbers sent by the client.
 */
export function sanitizeQuestionStates(rawStates) {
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

/**
 * Formats a persisted page subdocument for API consumers with its snapshot URL.
 */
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

export function pushProcessedKey(sheet, key) {
  if (!key) return;
  const list = (sheet.processedKeys || []).filter((k) => k !== key);
  list.push(key);
  sheet.processedKeys = list.slice(-MAX_PROCESSED_KEYS);
}

export function pushRevisionEntry(sheet, entry) {
  const list = [...(sheet.revisionHistory || []), entry];
  sheet.revisionHistory = list.slice(-MAX_REVISION_HISTORY);
}

/**
 * Executes a sheet mutation inside an optimistic-concurrency retry loop against MongoDB version checks.
 */
export async function withOptimisticSheetRetry(attempt, fn, maxAttempts = 5) {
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
    const previousSnapshots = sheet.pages.map((page) => page.snapshotPath).filter(Boolean);
    const outcome = await fn(sheet);
    if (outcome?.skipSave) return outcome;
    try {
      await sheet.save();
      const activeSnapshots = new Set(sheet.pages.map((page) => page.snapshotPath));
      await Promise.all(previousSnapshots.filter((snapshot) => !activeSnapshots.has(snapshot)).map(removeSnapshot));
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

/**
 * Applies an idempotent single-page save with revision conflict detection and snapshot storage.
 */
export async function applyPageSaveToSheet(sheet, attempt, body, actionLabel = "save") {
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
    snapshotInfo = await savePageSnapshot({
      attemptId: attempt._id,
      pageNumber,
      revision: nextPageRev,
      imageData: body.imageData,
    });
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

  if (existingIdx >= 0) sheet.pages[existingIdx] = nextPage;
  else sheet.pages.push(nextPage);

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

/**
 * Deletes and renumbers an answer page while remapping question page-links safely.
 */
export function removePageFromSheet(sheet, targetPage, idempotencyKey = "", { removeSnapshot = false } = {}) {
  const removed = sheet.pages.find((p) => p.pageNumber === targetPage);
  const filtered = sheet.pages
    .filter((p) => p.pageNumber !== targetPage)
    .sort((a, b) => a.pageNumber - b.pageNumber)
    .map((p, idx) => ({ ...p.toObject(), pageNumber: idx + 1 }));

  sheet.pages = filtered;
  if (removeSnapshot) {
    sheet.questionStates = (sheet.questionStates || []).map((qs) => ({
      ...qs.toObject(),
      linkedPages: (qs.linkedPages || [])
        .filter((n) => n !== targetPage)
        .map((n) => (n > targetPage ? n - 1 : n)),
    }));
  }

  const now = new Date();
  sheet.revision = (sheet.revision || 0) + 1;
  sheet.lastSavedAt = now;
  sheet.lastSyncedAt = now;
  if (idempotencyKey) pushProcessedKey(sheet, idempotencyKey);
  pushRevisionEntry(sheet, {
    sheetRevision: sheet.revision,
    pageId: removed?.pageId || "",
    pageNumber: targetPage,
    action: "delete",
    idempotencyKey,
    savedAt: now,
  });

  return { removed, now };
}

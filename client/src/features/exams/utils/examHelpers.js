/**
 * Pure utilities for examination question status evaluation, clock formatting,
 * progress computation, and offline-vs-server page reconciliation.
 */

export const STATUS_DISPLAY = {
  not_visited: "Not visited",
  visited: "Visited",
  partially_answered: "Partially answered",
  answered: "Answered",
  review: "Marked for review",
  unanswered: "Visited",
};

export const SYNC_LABELS = {
  saved: "Saved",
  saving: "Saving…",
  offline: "Offline",
  pending: "Pending synchronization",
  synchronizing: "Synchronizing…",
  failed: "Synchronization failed",
};

export function createUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function splitClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  return {
    hrs: String(Math.floor(s / 3600)).padStart(2, "0"),
    mins: String(Math.floor((s % 3600) / 60)).padStart(2, "0"),
    secs: String(s % 60).padStart(2, "0"),
  };
}

export function getTimerTone(remainingSeconds) {
  if (remainingSeconds === null) return "normal";
  if (remainingSeconds <= 300) return "critical";
  if (remainingSeconds <= 900) return "urgent";
  if (remainingSeconds <= 1800) return "warning";
  return "normal";
}

/**
 * Evaluates actual ink content on linked pages so merely visiting a question
 * never marks it as answered.
 */
export function evaluateQuestionStatus(qs, pages) {
  if (qs.markedForReview) return "review";
  const linked = pages.filter(
    (pg) =>
      qs.linkedPages.includes(pg.pageNumber) || (qs.questionLabel && pg.questionLabel === qs.questionLabel)
  );
  const inkStrokes = linked.flatMap((pg) =>
    (pg.strokes || []).filter((s) => s.tool !== "eraser" && s.points?.length > 0)
  );
  const totalPoints = inkStrokes.reduce((sum, s) => sum + (s.points?.length || 0), 0);
  const hasLegacyImage = linked.some((pg) => pg.hasInk && (!pg.strokes || pg.strokes.length === 0));

  if (inkStrokes.length >= 2 || totalPoints >= 12 || hasLegacyImage) {
    return "answered";
  }
  if (inkStrokes.length === 1 || totalPoints > 0) {
    return "partially_answered";
  }
  return qs.visited ? "visited" : "not_visited";
}

export function buildInitialQuestionStates(parsedQs, savedStates = [], savedPages = []) {
  const savedMap = new Map((savedStates || []).map((s) => [s.questionKey, s]));
  return parsedQs.map((q, idx) => {
    const existing = savedMap.get(q.questionKey);
    const linkedFromPages = savedPages
      .filter(
        (p) => p.questionLabel === q.label || (q.questionId && String(p.questionId) === String(q.questionId))
      )
      .map((p) => p.pageNumber);
    const linkedPages = [...new Set([...(existing?.linkedPages || []), ...linkedFromPages])].sort(
      (a, b) => a - b
    );
    const draftState = {
      questionKey: q.questionKey,
      questionNumber: q.number,
      questionLabel: q.label,
      visited: Boolean(existing?.visited || idx === 0),
      markedForReview: Boolean(existing?.markedForReview),
      linkedPages,
    };
    return {
      ...draftState,
      status: evaluateQuestionStatus(draftState, savedPages),
    };
  });
}

export function computeExamStats(questionStates) {
  const answeredCount = questionStates.filter((q) => q.status === "answered").length;
  const partialCount = questionStates.filter((q) => q.status === "partially_answered").length;
  const reviewCount = questionStates.filter((q) => q.status === "review").length;
  const unansweredCount = questionStates.filter((q) =>
    ["not_visited", "visited", "unanswered"].includes(q.status)
  ).length;
  const totalQs = Math.max(1, questionStates.length);
  const completionPct = Math.round((answeredCount / totalQs) * 100);
  return { answeredCount, partialCount, reviewCount, unansweredCount, completionPct };
}

/**
 * Reconciles server answer-booklet pages with unsynchronized local IndexedDB drafts.
 */
export function normalizeAndMergePages({ attemptStatus, serverRawPages, localDraft, queuedOps, parsed }) {
  const serverPages = (Array.isArray(serverRawPages) ? serverRawPages : []).map((p) => ({
    pageId: p.pageId || createUuid(),
    pageNumber: p.pageNumber,
    questionId: p.questionId || null,
    questionLabel: p.questionLabel || "",
    strokes: Array.isArray(p.strokes) ? p.strokes : [],
    hasInk: Boolean(p.hasInk || p.strokes?.length || p.snapshotUrl),
    contentHash: p.contentHash || "",
    dimensions: p.dimensions || { width: 900, height: 1240 },
    canvasMeta: p.canvasMeta || {},
    snapshotUrl: p.snapshotUrl || "",
    serverRevision: p.revision || 1,
    localRevision: p.revision || 1,
    lastModifiedAt: p.lastModifiedAt || p.updatedAt,
    lastSavedAt: p.lastSavedAt || p.updatedAt,
    dirty: false,
  }));

  let mergedPages = serverPages;
  let recoveredUnsyncedCount = 0;

  if (attemptStatus === "In Progress" && localDraft?.pages?.length) {
    const byId = new Map(serverPages.map((p) => [p.pageId, p]));
    const byNum = new Map(serverPages.map((p) => [p.pageNumber, p]));
    for (const dp of localDraft.pages) {
      const sp = byId.get(dp.pageId) || byNum.get(dp.pageNumber);
      const localIsNewer =
        dp.dirty ||
        (dp.localRevision && (!sp || dp.localRevision > sp.serverRevision)) ||
        (dp.lastModifiedAt &&
          sp?.lastSavedAt &&
          new Date(dp.lastModifiedAt).getTime() > new Date(sp.lastSavedAt).getTime());

      if (!sp || localIsNewer) {
        const merged = {
          ...(sp || {}),
          ...dp,
          serverRevision: sp?.serverRevision || dp.serverRevision || 0,
          dirty: Boolean(dp.dirty || queuedOps.some((q) => q.pageId === dp.pageId)),
        };
        byId.set(merged.pageId, merged);
        if (merged.dirty) recoveredUnsyncedCount++;
      }
    }
    mergedPages = [...byId.values()].sort((a, b) => a.pageNumber - b.pageNumber);
  }

  if (mergedPages.length === 0) {
    const firstQ = parsed.questions[0];
    mergedPages = [
      {
        pageId: createUuid(),
        pageNumber: 1,
        questionId: firstQ?.questionId || null,
        questionLabel: firstQ?.label || "Q1",
        strokes: [],
        hasInk: false,
        contentHash: "",
        serverRevision: 0,
        localRevision: 0,
        dirty: false,
      },
    ];
  }

  return { serverPages, mergedPages, recoveredUnsyncedCount };
}

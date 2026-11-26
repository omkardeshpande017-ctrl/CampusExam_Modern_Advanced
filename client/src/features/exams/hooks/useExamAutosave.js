import { useCallback, useEffect, useRef, useState } from "react";
import { tabletSheetsApi } from "../../../api/tabletSheets.api";
import {
  clearAttemptSyncOps,
  deleteOfflineDraft,
  enqueueSyncOp,
  getPendingSyncOps,
  removeSyncOp,
  saveOfflineDraft,
  updateSyncOp,
} from "../../handwriting/utils/offlineStore";

function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useExamAutosave({
  attemptId,
  examId,
  studentId,
  active,
  debounceMs = 1500,
  periodicSyncMs = 30000,
  maxRetries = 4,
  baseBackoffMs = 1000,
  onServerAck,
  onConflict,
}) {
  const [syncState, setSyncState] = useState("saved"); // saved | saving | offline | pending | synchronizing | failed
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [sheetRevision, setSheetRevision] = useState(0);
  const [lastError, setLastError] = useState("");
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  const debounceTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const queueLockRef = useRef(Promise.resolve(true));
  const flushingRef = useRef(false);

  const refreshPendingCount = useCallback(async () => {
    if (!attemptId) return 0;
    const ops = await getPendingSyncOps(attemptId);
    setPendingCount(ops.length);
    return ops.length;
  }, [attemptId]);

  const flushQueue = useCallback(
    async ({ isSync = false, forceResetRetries = false } = {}) => {
      if (!attemptId || !active) return true;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      const execute = async () => {
        const ops = await getPendingSyncOps(attemptId);
        setPendingCount(ops.length);
        if (ops.length === 0) {
          setSyncState(navigator.onLine ? "saved" : "offline");
          setLastError("");
          return true;
        }

        if (!navigator.onLine) {
          setOnline(false);
          setSyncState("offline");
          return false;
        }

        flushingRef.current = true;
        setSyncState(isSync || ops.length > 1 ? "synchronizing" : "saving");
        setLastError("");

        try {
          if (ops.length > 1) {
            const res = await tabletSheetsApi.syncQueue(
              attemptId,
              ops.map((o) => ({
                id: o.id,
                opType: o.opType,
                pageId: o.pageId,
                pageNumber: o.pageNumber,
                idempotencyKey: o.idempotencyKey,
                payload: o.payload,
              }))
            );

            let hadConflict = false;
            for (const item of res.results || []) {
              if (item.status === "synced" || item.status === "deduplicated") {
                if (item.opId !== null && item.opId !== undefined) await removeSyncOp(item.opId);
                onServerAck?.(item);
              } else if (item.status === "conflict") {
                hadConflict = true;
                onConflict?.(item);
              }
            }

            if (res.sheetRevision !== undefined) setSheetRevision(res.sheetRevision);
            if (res.lastSavedAt) setLastSavedAt(new Date(res.lastSavedAt));
            if (res.lastSyncedAt) setLastSyncedAt(new Date(res.lastSyncedAt));

            const remaining = await refreshPendingCount();
            if (hadConflict) {
              setSyncState("failed");
              setLastError("Revision conflict detected. Resolve conflict before continuing.");
              return false;
            }
            setSyncState(remaining === 0 ? "saved" : "pending");
            return remaining === 0;
          }

          // Single queued operation
          const op = ops[0];
          if (op.opType === "save_page") {
            const res = await tabletSheetsApi.savePage(attemptId, {
              ...op.payload,
              idempotencyKey: op.idempotencyKey,
            });
            await removeSyncOp(op.id);
            if (res.sheetRevision !== undefined) setSheetRevision(res.sheetRevision);
            if (res.lastSavedAt) setLastSavedAt(new Date(res.lastSavedAt));
            if (res.lastSyncedAt) setLastSyncedAt(new Date(res.lastSyncedAt));
            onServerAck?.({ ...res, opType: "save_page" });
          } else if (op.opType === "delete_page") {
            const res = await tabletSheetsApi.deletePage(attemptId, op.pageNumber);
            await removeSyncOp(op.id);
            if (res.sheetRevision !== undefined) setSheetRevision(res.sheetRevision);
            if (res.lastSavedAt) setLastSavedAt(new Date(res.lastSavedAt));
            if (res.lastSyncedAt) setLastSyncedAt(new Date(res.lastSyncedAt));
            onServerAck?.({ ...res, opType: "delete_page" });
          } else if (op.opType === "save_meta") {
            const res = await tabletSheetsApi.saveMeta(attemptId, op.payload);
            await removeSyncOp(op.id);
            if (res.sheetRevision !== undefined) setSheetRevision(res.sheetRevision);
            if (res.lastSavedAt) setLastSavedAt(new Date(res.lastSavedAt));
            if (res.lastSyncedAt) setLastSyncedAt(new Date(res.lastSyncedAt));
            onServerAck?.({ ...res, opType: "save_meta" });
          }

          const remaining = await refreshPendingCount();
          setSyncState(remaining === 0 ? "saved" : "pending");
          return remaining === 0;
        } catch (err) {
          if (err?.status === 409 && err?.details?.code === "REVISION_CONFLICT") {
            setSyncState("failed");
            setLastError(err.message || "Revision conflict on server.");
            onConflict?.({ ...err.details, opId: ops[0]?.id, localPayload: ops[0]?.payload });
            return false;
          }

          const msg = err?.message || "Save request failed.";
          setLastError(msg);
          if (!navigator.onLine) {
            setOnline(false);
            setSyncState("offline");
            return false;
          }

          const currentRetry = forceResetRetries ? 1 : (ops[0]?.retryCount || 0) + 1;
          await updateSyncOp(ops[0]?.id, { retryCount: currentRetry, lastError: msg });

          if (
            currentRetry <= maxRetries &&
            err?.status !== 409 &&
            err?.status !== 403 &&
            err?.status !== 401
          ) {
            setSyncState("pending");
            const jitter = Math.floor(Math.random() * 350);
            const delay = Math.min(30000, baseBackoffMs * 2 ** (currentRetry - 1) + jitter);
            retryTimerRef.current = setTimeout(() => {
              flushQueue({ isSync: true });
            }, delay);
          } else {
            setSyncState("failed");
          }
          return false;
        } finally {
          flushingRef.current = false;
        }
      };

      queueLockRef.current = queueLockRef.current.then(execute, execute);
      return queueLockRef.current;
    },
    [attemptId, active, maxRetries, baseBackoffMs, onServerAck, onConflict, refreshPendingCount]
  );

  const scheduleDebouncedSave = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      flushQueue({ isSync: false });
    }, debounceMs);
  }, [debounceMs, flushQueue]);

  const persistLocalState = useCallback(
    async (draftState) => {
      if (!attemptId || !active) return;
      await saveOfflineDraft(attemptId, {
        ...draftState,
        examId,
        studentId,
      });
    },
    [attemptId, active, examId, studentId]
  );

  const enqueuePageSave = useCallback(
    async (pageObj, questionStates, draftState) => {
      if (!attemptId || !active) return;
      await persistLocalState(draftState);
      await enqueueSyncOp({
        attemptId,
        opType: "save_page",
        pageId: pageObj.pageId,
        pageNumber: pageObj.pageNumber,
        localRevision: pageObj.localRevision || 1,
        idempotencyKey: newIdempotencyKey(),
        payload: {
          pageId: pageObj.pageId,
          pageNumber: pageObj.pageNumber,
          questionId: pageObj.questionId || null,
          questionLabel: pageObj.questionLabel || "",
          strokes: pageObj.strokes || [],
          dimensions: pageObj.dimensions || { width: 900, height: 1240 },
          canvasMeta: pageObj.canvasMeta || {},
          hasInk: Boolean(pageObj.hasInk),
          contentHash: pageObj.contentHash || "",
          clientModifiedAt: pageObj.lastModifiedAt || new Date().toISOString(),
          baseRevision: pageObj.serverRevision || 0,
          imageData: pageObj.imageData || undefined,
          questionStates,
        },
      });
      await refreshPendingCount();
      setSyncState(navigator.onLine ? "pending" : "offline");
      scheduleDebouncedSave();
    },
    [attemptId, active, persistLocalState, refreshPendingCount, scheduleDebouncedSave]
  );

  const enqueueMetaSave = useCallback(
    async (payload, draftState) => {
      if (!attemptId || !active) return;
      await persistLocalState(draftState);
      await enqueueSyncOp({
        attemptId,
        opType: "save_meta",
        pageId: "meta",
        idempotencyKey: newIdempotencyKey(),
        payload,
      });
      await refreshPendingCount();
      setSyncState(navigator.onLine ? "pending" : "offline");
      scheduleDebouncedSave();
    },
    [attemptId, active, persistLocalState, refreshPendingCount, scheduleDebouncedSave]
  );

  const enqueuePageDelete = useCallback(
    async (pageNumber, pageId, draftState) => {
      if (!attemptId || !active) return;
      await persistLocalState(draftState);
      await enqueueSyncOp({
        attemptId,
        opType: "delete_page",
        pageId,
        pageNumber,
        idempotencyKey: newIdempotencyKey(),
        payload: { pageNumber, pageId },
      });
      await refreshPendingCount();
      setSyncState(navigator.onLine ? "pending" : "offline");
      flushQueue({ isSync: false });
    },
    [attemptId, active, persistLocalState, refreshPendingCount, flushQueue]
  );

  const clearAfterSubmit = useCallback(async () => {
    if (!attemptId) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    await clearAttemptSyncOps(attemptId);
    await deleteOfflineDraft(attemptId);
    setPendingCount(0);
    setSyncState("saved");
  }, [attemptId]);

  // Network online / offline listeners
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      flushQueue({ isSync: true, forceResetRetries: true });
    };
    const handleOffline = () => {
      setOnline(false);
      setSyncState("offline");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [flushQueue]);

  // Periodic backup synchronization (30 seconds)
  useEffect(() => {
    if (!attemptId || !active) return;
    const interval = setInterval(() => {
      if (navigator.onLine && !flushingRef.current) {
        flushQueue({ isSync: true });
      }
    }, periodicSyncMs);
    return () => clearInterval(interval);
  }, [attemptId, active, periodicSyncMs, flushQueue]);

  // Lifecycle flush when student hides tab or leaves page
  useEffect(() => {
    if (!attemptId || !active) return;
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flushQueue({ isSync: true });
      }
    };
    const handlePageHide = () => {
      flushQueue({ isSync: true });
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [attemptId, active, flushQueue]);

  return {
    syncState,
    setSyncState,
    pendingCount,
    lastSavedAt,
    setLastSavedAt,
    lastSyncedAt,
    setLastSyncedAt,
    sheetRevision,
    setSheetRevision,
    lastError,
    online,
    refreshPendingCount,
    persistLocalState,
    enqueuePageSave,
    enqueueMetaSave,
    enqueuePageDelete,
    flushQueue,
    clearAfterSubmit,
  };
}

import test from "node:test";
import assert from "node:assert/strict";
import {
  clearAttemptSyncOps,
  deleteOfflineDraft,
  enqueueSyncOp,
  getAllOfflineDrafts,
  getOfflineDraft,
  getPendingSyncOps,
  removeSyncOp,
  saveOfflineDraft,
  updateSyncOp,
} from "../../client/src/features/handwriting/utils/offlineStore.js";
import { computeStrokesHash } from "../../client/src/features/handwriting/utils/strokeRenderer.js";

test("Client offlineStore draft persistence and queue coalescing", async () => {
  const attemptId = "attempt-offline-test-1";
  await clearAttemptSyncOps(attemptId);
  await deleteOfflineDraft(attemptId);

  // Save draft and verify recovery
  await saveOfflineDraft(attemptId, {
    activeQuestionIndex: 2,
    activePageNumber: 3,
    pages: [{ pageId: "pg-1", pageNumber: 1, dirty: true, strokes: [{ id: "s1", points: [[10, 20, 0.5]] }] }],
  });
  const loaded = await getOfflineDraft(attemptId);
  assert.equal(loaded.activeQuestionIndex, 2);
  assert.equal(loaded.activePageNumber, 3);
  assert.equal((await getAllOfflineDrafts()).length, 1);

  // Enqueue two save_page ops for the same pageId and verify coalescing preserves earliest baseRevision
  await enqueueSyncOp({
    attemptId,
    opType: "save_page",
    pageId: "pg-1",
    pageNumber: 1,
    localRevision: 2,
    idempotencyKey: "k1",
    payload: {
      pageId: "pg-1",
      pageNumber: 1,
      baseRevision: 1,
      strokes: [{ id: "s1", points: [[1, 2, 0.5]] }],
    },
  });
  await enqueueSyncOp({
    attemptId,
    opType: "save_page",
    pageId: "pg-1",
    pageNumber: 1,
    localRevision: 3,
    idempotencyKey: "k2",
    payload: {
      pageId: "pg-1",
      pageNumber: 1,
      baseRevision: 2,
      strokes: [
        { id: "s1", points: [[1, 2, 0.5]] },
        { id: "s2", points: [[3, 4, 0.5]] },
      ],
    },
  });

  const ops = await getPendingSyncOps(attemptId);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].localRevision, 3);
  assert.equal(ops[0].idempotencyKey, "k2");
  assert.equal(ops[0].payload.baseRevision, 1);
  assert.equal(ops[0].payload.strokes.length, 2);

  await updateSyncOp(ops[0].id, { retryCount: 2, lastError: "Network timeout" });
  const afterUpdate = await getPendingSyncOps(attemptId);
  assert.equal(afterUpdate[0].retryCount, 2);

  await removeSyncOp(ops[0].id);
  assert.equal((await getPendingSyncOps(attemptId)).length, 0);

  // Hash determinism check
  const h1 = computeStrokesHash(
    [{ id: "s1", tool: "pen", color: "#000", width: 2, points: [[10, 20, 0.5]] }],
    "Q1"
  );
  const h2 = computeStrokesHash(
    [{ id: "s1", tool: "pen", color: "#000", width: 2, points: [[10, 20, 0.5]] }],
    "Q1"
  );
  const h3 = computeStrokesHash(
    [{ id: "s1", tool: "pen", color: "#000", width: 2, points: [[10, 20, 0.5]] }],
    "Q2"
  );
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  await deleteOfflineDraft(attemptId);
});

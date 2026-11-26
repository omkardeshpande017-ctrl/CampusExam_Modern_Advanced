/**
 * IndexedDB offline persistence & ordered synchronization queue for CampusExam.
 * Falls back cleanly to in-memory Maps when IndexedDB is unavailable.
 */

const DB_NAME = "campusexam_offline_v1";
const DB_VERSION = 1;
const STORE_DRAFTS = "drafts";
const STORE_QUEUE = "syncQueue";

const memDrafts = new Map();
let memQueueSeq = 1;
const memQueue = [];

let dbPromise = null;

function openDb() {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
          db.createObjectStore(STORE_DRAFTS, { keyPath: "attemptId" });
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const qs = db.createObjectStore(STORE_QUEUE, { keyPath: "id", autoIncrement: true });
          qs.createIndex("by_attempt", "attemptId", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function getOfflineDraft(attemptId) {
  if (!attemptId) return null;
  const db = await openDb();
  if (!db) return memDrafts.get(attemptId) || null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_DRAFTS, "readonly");
    const req = tx.objectStore(STORE_DRAFTS).get(attemptId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(memDrafts.get(attemptId) || null);
  });
}

export async function getAllOfflineDrafts() {
  const db = await openDb();
  if (!db) return [...memDrafts.values()];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_DRAFTS, "readonly");
    const req = tx.objectStore(STORE_DRAFTS).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}

export async function saveOfflineDraft(attemptId, draft) {
  if (!attemptId) return;
  const record = { ...draft, attemptId, updatedAt: Date.now() };
  memDrafts.set(attemptId, record);
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_DRAFTS, "readwrite");
    tx.objectStore(STORE_DRAFTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function deleteOfflineDraft(attemptId) {
  if (!attemptId) return;
  memDrafts.delete(attemptId);
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_DRAFTS, "readwrite");
    tx.objectStore(STORE_DRAFTS).delete(attemptId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getPendingSyncOps(attemptId) {
  const db = await openDb();
  if (!db) {
    return memQueue.filter((op) => op.attemptId === attemptId).sort((a, b) => a.id - b.id);
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_QUEUE, "readonly");
    const idx = tx.objectStore(STORE_QUEUE).index("by_attempt");
    const req = idx.getAll(attemptId);
    req.onsuccess = () => resolve((req.result || []).sort((a, b) => a.id - b.id));
    req.onerror = () => resolve([]);
  });
}

/**
 * Enqueues an operation into the ordered sync queue.
 * Coalesces unstarted save_page operations for the same (attemptId, pageId)
 * while preserving the earliest baseRevision so revision checks stay intact.
 */
export async function enqueueSyncOp(op) {
  const db = await openDb();
  const existing = await getPendingSyncOps(op.attemptId);
  const match =
    op.opType === "save_page"
      ? existing.find((item) => item.opType === "save_page" && item.pageId === op.pageId && !item.inFlight)
      : null;

  if (match) {
    const updated = {
      ...match,
      pageNumber: op.pageNumber,
      payload: {
        ...op.payload,
        baseRevision: match.payload?.baseRevision ?? op.payload?.baseRevision,
      },
      localRevision: op.localRevision,
      idempotencyKey: op.idempotencyKey,
      updatedAt: Date.now(),
    };
    if (!db) {
      const idx = memQueue.findIndex((i) => i.id === match.id);
      if (idx >= 0) memQueue[idx] = updated;
      return updated;
    }
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_QUEUE, "readwrite");
      tx.objectStore(STORE_QUEUE).put(updated);
      tx.oncomplete = () => resolve(updated);
      tx.onerror = () => resolve(updated);
    });
  }

  const record = {
    attemptId: op.attemptId,
    opType: op.opType,
    pageId: op.pageId || "",
    pageNumber: op.pageNumber || 0,
    payload: op.payload || {},
    localRevision: op.localRevision || 1,
    idempotencyKey: op.idempotencyKey || "",
    retryCount: 0,
    lastError: "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  if (!db) {
    const withId = { ...record, id: memQueueSeq++ };
    memQueue.push(withId);
    return withId;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    const req = tx.objectStore(STORE_QUEUE).add(record);
    req.onsuccess = () => resolve({ ...record, id: req.result });
    req.onerror = () => resolve(record);
  });
}

export async function removeSyncOp(id) {
  if (id === undefined || id === null) return;
  const idx = memQueue.findIndex((i) => i.id === id);
  if (idx >= 0) memQueue.splice(idx, 1);
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function updateSyncOp(id, patch) {
  const idx = memQueue.findIndex((i) => i.id === id);
  if (idx >= 0) memQueue[idx] = { ...memQueue[idx], ...patch, updatedAt: Date.now() };
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    const store = tx.objectStore(STORE_QUEUE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      if (getReq.result) {
        store.put({ ...getReq.result, ...patch, updatedAt: Date.now() });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function clearAttemptSyncOps(attemptId) {
  for (let i = memQueue.length - 1; i >= 0; i--) {
    if (memQueue[i].attemptId === attemptId) memQueue.splice(i, 1);
  }
  const ops = await getPendingSyncOps(attemptId);
  const db = await openDb();
  if (!db || !ops.length) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    const store = tx.objectStore(STORE_QUEUE);
    for (const op of ops) store.delete(op.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

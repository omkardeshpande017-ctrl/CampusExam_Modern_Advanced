import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const DEFAULT_STORAGE_DIR = path.resolve(process.cwd(), "storage", "answer-sheets");

export function getStorageRoot() {
  return process.env.ANSWER_SHEET_STORAGE_DIR
    ? path.resolve(process.env.ANSWER_SHEET_STORAGE_DIR)
    : DEFAULT_STORAGE_DIR;
}

export async function verifyStorageWritable() {
  try {
    const root = getStorageRoot();
    await fs.mkdir(root, { recursive: true });
    const probe = path.join(root, `.health-${process.pid}.tmp`);
    await fs.writeFile(probe, "ok");
    await fs.unlink(probe);
    return true;
  } catch {
    return false;
  }
}

function safeSegment(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_-]/g, "");
}

export async function savePageSnapshotToDisk({ attemptId, pageNumber, revision, imageData }) {
  if (typeof imageData !== "string") return null;
  const match = imageData.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw Object.assign(new Error("Page image must be a valid PNG, JPEG, or WebP data URI."), {
      status: 400,
    });
  }
  const ext = match[1] === "jpeg" ? "jpg" : match[1];
  const mimeType = `image/${match[1]}`;
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length > 1400000) {
    throw Object.assign(new Error("Page image exceeds maximum size of 1.3 MB."), { status: 400 });
  }

  const safeAttempt = safeSegment(attemptId);
  if (!safeAttempt) {
    throw Object.assign(new Error("Invalid attempt identifier for snapshot storage."), { status: 400 });
  }
  const root = getStorageRoot();
  const attemptDir = path.join(root, safeAttempt);
  await fs.mkdir(attemptDir, { recursive: true });

  const fileName = `page-${Number(pageNumber)}-rev-${Number(revision)}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  const relPath = path.join(safeAttempt, fileName);
  const absPath = path.resolve(root, relPath);
  if (!absPath.startsWith(root + path.sep)) {
    throw Object.assign(new Error("Invalid snapshot target path."), { status: 400 });
  }
  await fs.writeFile(absPath, buffer);

  return {
    snapshotPath: relPath,
    snapshotMime: mimeType,
    byteLength: buffer.length,
  };
}

export async function readSnapshotFromDisk(snapshotPath) {
  if (!snapshotPath) return null;
  const root = getStorageRoot();
  const resolved = path.resolve(root, snapshotPath);
  if (!resolved.startsWith(root + path.sep)) {
    throw Object.assign(new Error("Invalid snapshot path."), { status: 400 });
  }
  return fs.readFile(resolved);
}

export async function removeSnapshotFromDisk(snapshotPath) {
  if (!snapshotPath) return;
  try {
    const root = getStorageRoot();
    const resolved = path.resolve(root, snapshotPath);
    if (resolved.startsWith(root + path.sep)) {
      await fs.unlink(resolved);
    }
  } catch {
    // Best-effort cleanup
  }
}

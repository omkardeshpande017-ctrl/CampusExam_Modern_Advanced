import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import mongoose from "mongoose";

const DEFAULT_STORAGE_DIR = path.resolve(process.cwd(), "storage", "answer-sheets");
const mongoPrefix = "mongodb:";
const snapshots = () => mongoose.connection.db.collection("answer_sheet_snapshots");

export function getStorageRoot() {
  return process.env.ANSWER_SHEET_STORAGE_DIR
    ? path.resolve(process.env.ANSWER_SHEET_STORAGE_DIR)
    : DEFAULT_STORAGE_DIR;
}

export async function verifyStorageWritable() {
  try {
    if (process.env.ANSWER_SHEET_STORAGE === "mongodb") {
      const id = `${mongoPrefix}health-${crypto.randomUUID()}`;
      await snapshots().insertOne({ _id: id });
      await snapshots().deleteOne({ _id: id });
      return true;
    }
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

export async function savePageSnapshot({ attemptId, pageNumber, revision, imageData }) {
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
  const fileName = `page-${Number(pageNumber)}-rev-${Number(revision)}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  const relPath = path.join(safeAttempt, fileName);
  const snapshotInfo = { snapshotPath: relPath, snapshotMime: mimeType, byteLength: buffer.length };
  if (process.env.ANSWER_SHEET_STORAGE === "mongodb") {
    snapshotInfo.snapshotPath = `${mongoPrefix}${safeAttempt}/${fileName}`;
    await snapshots().insertOne({ _id: snapshotInfo.snapshotPath, image: buffer });
    return snapshotInfo;
  }

  const root = getStorageRoot();
  await fs.mkdir(path.join(root, safeAttempt), { recursive: true });
  const absPath = path.resolve(root, relPath);
  if (!absPath.startsWith(root + path.sep)) {
    throw Object.assign(new Error("Invalid snapshot target path."), { status: 400 });
  }
  await fs.writeFile(absPath, buffer);

  return snapshotInfo;
}

export async function readSnapshot(snapshotPath) {
  if (!snapshotPath) return null;
  if (snapshotPath.startsWith(mongoPrefix)) {
    const snapshot = await snapshots().findOne({ _id: snapshotPath }, { promoteBuffers: true });
    return snapshot?.image ?? null;
  }
  const root = getStorageRoot();
  const resolved = path.resolve(root, snapshotPath);
  if (!resolved.startsWith(root + path.sep)) {
    throw Object.assign(new Error("Invalid snapshot path."), { status: 400 });
  }
  return fs.readFile(resolved);
}

export async function removeSnapshot(snapshotPath) {
  if (!snapshotPath) return;
  try {
    if (snapshotPath.startsWith(mongoPrefix)) {
      await snapshots().deleteOne({ _id: snapshotPath });
      return;
    }
    const root = getStorageRoot();
    const resolved = path.resolve(root, snapshotPath);
    if (resolved.startsWith(root + path.sep)) {
      await fs.unlink(resolved);
    }
  } catch {
    // Best-effort cleanup
  }
}

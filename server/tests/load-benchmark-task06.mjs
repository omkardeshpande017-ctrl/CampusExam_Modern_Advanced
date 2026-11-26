/**
 * Isolated Synthetic Load & Concurrency Benchmark (50 -> 100 -> 250 -> 500 concurrent operations)
 * Usage: node server/tests/load-benchmark-task06.mjs
 */
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import User from "../src/models/User.js";
import Exam from "../src/models/Exam.js";

process.env.NODE_ENV = "test";
const BENCH_URI = process.env.BENCH_MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam_bench_task06";
const JWT_SECRET = process.env.JWT_SECRET || "development-only-change-me";

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx] * 10) / 10;
}

async function runStage(name, tasks) {
  const latencies = [];
  let failures = 0;
  const errorReasons = {};
  const startAll = performance.now();
  await Promise.all(
    tasks.map(async (fn) => {
      const t0 = performance.now();
      try {
        const status = await fn();
        if (status >= 500) {
          failures++;
          errorReasons[`HTTP_${status}`] = (errorReasons[`HTTP_${status}`] || 0) + 1;
        }
      } catch (err) {
        failures++;
        const code = err?.cause?.code || err?.code || err?.message || "FETCH_ERR";
        errorReasons[code] = (errorReasons[code] || 0) + 1;
      } finally {
        latencies.push(performance.now() - t0);
      }
    })
  );
  const totalMs = Math.round(performance.now() - startAll);
  latencies.sort((a, b) => a - b);
  return {
    stage: name,
    requests: tasks.length,
    totalMs,
    throughputRps: Math.round((tasks.length / Math.max(1, totalMs)) * 1000),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    failures,
    ...(failures ? { errorReasons } : {}),
    rssMb: Math.round(process.memoryUsage().rss / 1048576),
  };
}

async function reqJson(baseUrl, route, method, token, body) {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  await res.arrayBuffer();
  return res.status;
}

const tempStorage = await fs.mkdtemp(path.join(os.tmpdir(), "campusexam-bench-"));
process.env.ANSWER_SHEET_STORAGE_DIR = tempStorage;

await mongoose.connect(BENCH_URI, { maxPoolSize: 100 });
await mongoose.connection.dropDatabase();

const server = http.createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
await new Promise((resolve) => server.listen(0, "127.0.0.1", 1024, resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

try {
  const passwordHash = await bcrypt.hash("Bench@1234", 10);
  const admin = await User.create({
    name: "Bench Admin",
    email: "bench_admin@test.edu",
    passwordHash,
    role: "Admin",
    department: "CSE",
    active: true,
  });

  // Provision 500 synthetic students in bulk
  const studentDocs = await User.insertMany(
    Array.from({ length: 500 }, (_, i) => ({
      name: `Bench Student ${i + 1}`,
      email: `bench_s${i + 1}@test.edu`,
      studentId: `BENCH${String(i + 1).padStart(4, "0")}`,
      passwordHash,
      role: "Student",
      department: "CSE",
      semester: 5,
      section: "A",
      active: true,
    }))
  );

  const tokens = studentDocs.map((u) =>
    jwt.sign({ sub: u._id.toString(), role: "Student", ver: 0 }, JWT_SECRET, { expiresIn: "1h" })
  );

  const exam = await Exam.create({
    title: "Benchmark Load Exam",
    subject: "Systems Engineering",
    subjectCode: "CS999",
    scheduledAt: new Date(Date.now() - 60000),
    durationMinutes: 120,
    status: "Active",
    createdBy: admin._id,
    department: "CSE",
    assignedStudents: studentDocs.map((u) => u._id),
  });

  const sampleStrokes = [
    {
      id: "st-b1",
      tool: "pen",
      color: "#1e3a8a",
      width: 2.8,
      points: Array.from({ length: 30 }, (_, k) => [k * 10, 120 + (k % 5) * 3, 0.5]),
    },
  ];

  const report = [];
  for (const concurrency of [50, 100, 250, 500]) {
    const startBatch = await runStage(
      `${concurrency}_concurrent_starts`,
      tokens.slice(0, concurrency).map((tok) => async () => {
        const res = await fetch(`${baseUrl}/attempts/exam/${exam._id}/start`, {
          method: "POST",
          headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
        });
        await res.arrayBuffer();
        return res.status;
      })
    );
    report.push(startBatch);
  }

  // Fetch started attempt IDs for autosave + submit benchmark on 250 students
  const attemptsRes = await mongoose.connection
    .collection("examattempts")
    .find({ exam: exam._id })
    .project({ _id: 1, student: 1 })
    .toArray();
  const tokenByUser = new Map(studentDocs.map((s, idx) => [String(s._id), tokens[idx]]));

  for (const concurrency of [50, 100, 250, 500]) {
    const slice = attemptsRes.slice(0, concurrency);
    const autosaveRes = await runStage(
      `${concurrency}_concurrent_autosaves`,
      slice.map(
        (a, idx) => () =>
          reqJson(baseUrl, `/tablet-sheets/${a._id}/page`, "PUT", tokenByUser.get(String(a.student)), {
            pageNumber: 1,
            pageId: `pg-${a._id}`,
            strokes: sampleStrokes,
            idempotencyKey: `bench-save-${concurrency}-${idx}`,
          })
      )
    );
    report.push(autosaveRes);
  }

  const submitRes = await runStage(
    `500_concurrent_submits`,
    attemptsRes.slice(0, 500).map(
      (a, idx) => () =>
        reqJson(baseUrl, `/tablet-sheets/${a._id}/submit`, "POST", tokenByUser.get(String(a.student)), {
          idempotencyKey: `bench-sub-${idx}`,
        })
    )
  );
  report.push(submitRes);

  console.log(
    JSON.stringify({ benchmark: "CampusExam Task 06 Isolated Load Test", stages: report }, null, 2)
  );
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(tempStorage, { recursive: true, force: true });
}

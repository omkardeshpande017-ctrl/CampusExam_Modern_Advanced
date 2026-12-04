import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { verifyStorageWritable } from "./utils/sheet-storage.js";
import {
  sanitizeInputs,
  createCorsOptions,
  correlationAndLogger,
  gzipCompression,
} from "./middleware/security.js";
import authRoutes from "./routes/auth.js";
import examRoutes from "./routes/exams.js";
import resultRoutes from "./routes/results.js";
import revaluationRoutes from "./routes/revaluation.js";
import academicsRoutes from "./routes/academics.js";
import questionBankRoutes from "./routes/question-bank.js";
import attemptRoutes from "./routes/attempts.js";
import notificationRoutes from "./routes/notifications.js";
import announcementRoutes from "./routes/announcements.js";
import reportRoutes from "./routes/reports.js";
import facultyAssignmentRoutes from "./routes/faculty-assignments.js";
import paperSubmissionRoutes from "./routes/paper-submissions.js";
import tabletSheetRoutes from "./routes/tablet-sheets.js";
import evaluationRoutes from "./routes/evaluations.js";
import userRoutes from "./routes/users.js";
import operationsRoutes from "./routes/operations.js";
import institutionRoutes from "./routes/institution.js";

const app = express();
const startedAt = Date.now();

app.disable("x-powered-by");
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  })
);
app.use(cors(createCorsOptions()));
app.use(correlationAndLogger);
app.use(gzipCompression);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.use(sanitizeInputs);

const isTest = process.env.NODE_ENV === "test";
const limiter = (windowMs, max) =>
  rateLimit({
    windowMs,
    max: isTest ? 5000 : max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many requests. Please wait a moment before trying again." },
  });

app.use("/api/auth/login", limiter(15 * 60 * 1000, Number(process.env.LOGIN_RATE_LIMIT_MAX || 40)));
app.use("/api/auth/register", limiter(60 * 60 * 1000, 15));
app.use("/api/auth/forgot-password", limiter(15 * 60 * 1000, 8));
app.use("/api/auth/reset-password", limiter(15 * 60 * 1000, 12));
app.use("/api/auth/change-password", limiter(15 * 60 * 1000, 8));
app.use("/api/", limiter(60 * 1000, Number(process.env.RATE_LIMIT_MAX || 600)));

app.get("/api/health", (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    status: "ok",
    service: "CampusExam API",
    version: "3.0.0",
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    memoryMb: Math.round(mem.rss / 1048576),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/ready", async (_req, res) => {
  let dbReady = mongoose.connection.readyState === 1;
  if (dbReady) {
    try {
      await mongoose.connection.db.admin().ping();
    } catch {
      dbReady = false;
    }
  }
  const storageReady = await verifyStorageWritable();
  const ready = dbReady && storageReady;
  res.status(ready ? 200 : 503).json({
    ready,
    database: dbReady ? "connected" : "unavailable",
    storage: storageReady ? "writable" : "unavailable",
    checkedAt: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/exams", examRoutes);
app.use("/api/results", resultRoutes);
app.use("/api/revaluation", revaluationRoutes);
app.use("/api/academics", academicsRoutes);
app.use("/api/question-bank", questionBankRoutes);
app.use("/api/attempts", attemptRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/faculty-assignments", facultyAssignmentRoutes);
app.use("/api/paper-submissions", paperSubmissionRoutes);
app.use("/api/tablet-sheets", tabletSheetRoutes);
app.use("/api/evaluations", evaluationRoutes);
app.use("/api/users", userRoutes);
app.use("/api/operations", operationsRoutes);
app.use("/api/institution", institutionRoutes);

if (process.env.CLIENT_DIST_DIR) {
  const baseDirectory = process.env.RENDER_EXTERNAL_URL
    ? fileURLToPath(new URL("../../", import.meta.url))
    : process.cwd();
  const clientDirectory = path.resolve(baseDirectory, process.env.CLIENT_DIST_DIR);
  app.use(express.static(clientDirectory));
  app.get(/^\/(?!api(?:\/|$)|assets(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(clientDirectory, "index.html"));
  });
}

app.use((req, res) => {
  res
    .status(404)
    .json({ message: `Route not found: ${req.method} ${req.originalUrl}`, requestId: req.requestId });
});

app.use((err, req, res, _next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Malformed JSON request payload.", requestId: req.requestId });
  }
  if (err?.name === "CastError") {
    return res.status(400).json({ message: "Invalid resource identifier format.", requestId: req.requestId });
  }
  if (err?.name === "ValidationError") {
    return res.status(400).json({ message: err.message || "Validation failed.", requestId: req.requestId });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ message: "Duplicate record conflict.", requestId: req.requestId });
  }

  const status = Number(err?.status || err?.statusCode) || 500;
  if (status >= 500) {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "error",
        requestId: req.requestId,
        path: req.originalUrl?.split("?")[0],
        error: err?.message || "Unexpected error",
        stack: process.env.NODE_ENV === "production" ? undefined : err?.stack,
      })
    );
  }
  res.status(status).json({
    message: status >= 500 ? "Internal server error" : err.message,
    requestId: req.requestId,
  });
});

export default app;

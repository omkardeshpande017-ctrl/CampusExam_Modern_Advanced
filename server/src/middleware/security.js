import crypto from "node:crypto";
import zlib from "node:zlib";

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function sanitizeValue(value, depth = 0) {
  if (depth > 16 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (DANGEROUS_KEYS.has(k) || k.startsWith("$") || k.includes(".")) {
        continue;
      }
      clean[k] = sanitizeValue(v, depth + 1);
    }
    return clean;
  }
  return value;
}

/**
 * Strips MongoDB $-operator keys and prototype-pollution properties recursively
 * from req.body, req.query, and req.params.
 */
export function sanitizeInputs(req, _res, next) {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === "object") {
    const cleanQuery = sanitizeValue(req.query);
    for (const key of Object.keys(req.query)) {
      if (!(key in cleanQuery)) delete req.query[key];
      else req.query[key] = cleanQuery[key];
    }
  }
  if (req.params && typeof req.params === "object") {
    for (const [k, v] of Object.entries(req.params)) {
      if (typeof v === "string" && (v.startsWith("$") || v.includes("\0"))) {
        req.params[k] = v.replace(/^\$+/, "").replace(/\0/g, "");
      }
    }
  }
  next();
}

/**
 * Validates allowed CORS origins supporting comma-separated CLIENT_URL entries.
 */
export function createCorsOptions() {
  const raw = process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:5173";
  const allowedOrigins = new Set(
    raw
      .split(",")
      .map((s) => s.trim().replace(/\/$/, ""))
      .filter(Boolean)
  );
  return {
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/$/, "");
      if (allowedOrigins.has(normalized)) return callback(null, true);
      return callback(Object.assign(new Error("Origin not permitted by CORS policy."), { status: 403 }));
    },
    credentials: false,
    exposedHeaders: ["X-Request-Id"],
  };
}

/**
 * Attaches X-Request-Id correlation IDs and logs structured diagnostics without
 * exposing secrets, passwords, tokens, or raw handwritten strokes.
 */
export function correlationAndLogger(req, res, next) {
  const incoming =
    typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 64) : "";
  const requestId = incoming || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  const startedAt = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number((process.hrtime.bigint() - startedAt) / 1000000n);
    const status = res.statusCode;
    const inTestRunner = process.env.NODE_ENV === "test" || Boolean(process.env.NODE_TEST_CONTEXT);
    const isAuthOrError = status >= 400 || durationMs >= 1000;
    if (inTestRunner && status < 500) return;
    if (!isAuthOrError && process.env.LOG_ALL_REQUESTS !== "true") return;

    const entry = {
      ts: new Date().toISOString(),
      level: status >= 500 ? "error" : status >= 400 ? "warn" : "info",
      requestId,
      method: req.method,
      path: req.originalUrl?.split("?")[0] || req.path,
      status,
      durationMs,
      role: req.user?.role || "anonymous",
      userId: req.user?._id ? String(req.user._id) : undefined,
    };
    const line = JSON.stringify(entry);
    if (status >= 500) console.error(line);
    else console.info(line);
  });

  next();
}

/**
 * Zero-dependency gzip compression for JSON & text responses >= 1024 bytes.
 */
export function gzipCompression(req, res, next) {
  const accept = String(req.headers["accept-encoding"] || "");
  if (!accept.includes("gzip")) return next();

  const origJson = res.json.bind(res);
  res.json = (body) => {
    if (res.headersSent) return origJson(body);
    const jsonStr = JSON.stringify(body);
    if (!jsonStr || jsonStr.length < 1024) {
      return origJson(body);
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Vary", "Accept-Encoding");
    const gz = zlib.gzipSync(Buffer.from(jsonStr));
    return res.send(gz);
  };
  next();
}

import crypto from "node:crypto";

export const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;

/** Store only the SHA-256 digest in the database; return the raw token once for delivery. */
export function createPasswordResetToken({ now = Date.now(), ttlMs = PASSWORD_RESET_TTL_MS } = {}) {
  const token = crypto.randomBytes(32).toString("hex");
  return {
    token,
    tokenHash: hashPasswordResetToken(token),
    expiresAt: new Date(now + ttlMs),
  };
}

export function hashPasswordResetToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export function isPasswordResetExpired(expiresAt, now = Date.now()) {
  const timestamp = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime();
  return !Number.isFinite(timestamp) || timestamp <= now;
}

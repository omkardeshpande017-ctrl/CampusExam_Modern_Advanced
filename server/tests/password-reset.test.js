import test from "node:test";
import assert from "node:assert/strict";
import {
  createPasswordResetToken,
  hashPasswordResetToken,
  isPasswordResetExpired,
  PASSWORD_RESET_TTL_MS,
} from "../src/utils/password-reset.js";

test("password reset token is random and only its digest is intended for storage", () => {
  const first = createPasswordResetToken({ now: 1_000_000 });
  const second = createPasswordResetToken({ now: 1_000_000 });
  assert.match(first.token, /^[a-f0-9]{64}$/);
  assert.match(first.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(first.token, first.tokenHash);
  assert.notEqual(first.token, second.token);
  assert.equal(first.tokenHash, hashPasswordResetToken(first.token));
  assert.equal(first.expiresAt.getTime(), 1_000_000 + PASSWORD_RESET_TTL_MS);
});

test("password reset expiry treats expired and invalid dates as expired", () => {
  assert.equal(isPasswordResetExpired(new Date(1000), 1000), true);
  assert.equal(isPasswordResetExpired(new Date(1001), 1000), false);
  assert.equal(isPasswordResetExpired("not-a-date", 1000), true);
});

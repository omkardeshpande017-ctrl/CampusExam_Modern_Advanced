import test from "node:test";
import assert from "node:assert/strict";
import { safeUser } from "../src/utils/safeUser.js";
test("safeUser removes sensitive fields", () => {
  const user = safeUser({ name: "Demo", password: "x", passwordHash: "y", resetToken: "z" });
  assert.equal(user.name, "Demo");
  assert.equal("password" in user, false);
  assert.equal("passwordHash" in user, false);
  assert.equal("resetToken" in user, false);
});
test("safeUser handles null", () => assert.equal(safeUser(null), null));

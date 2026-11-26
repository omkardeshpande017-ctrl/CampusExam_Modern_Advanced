import test from "node:test";
import assert from "node:assert/strict";
import { pagination } from "../src/utils/pagination.js";
import { safeUser } from "../src/utils/safeUser.js";

test("pagination defaults safely", () => assert.deepEqual(pagination({}), { page: 1, limit: 20, skip: 0 }));
test("pagination bounds limit and calculates offset", () =>
  assert.deepEqual(pagination({ page: "3", limit: "1000" }), { page: 3, limit: 100, skip: 200 }));
test("pagination ignores invalid values", () =>
  assert.deepEqual(pagination({ page: "-2", limit: "x" }), { page: 1, limit: 20, skip: 0 }));
test("safeUser removes credentials", () => {
  const user = safeUser({
    name: "Demo",
    passwordHash: "secret",
    resetToken: "secret",
    email: "demo@example.com",
  });
  assert.equal(user.name, "Demo");
  assert.equal(user.email, "demo@example.com");
  assert.equal("passwordHash" in user, false);
  assert.equal("resetToken" in user, false);
});
test("safeUser handles null", () => assert.equal(safeUser(null), null));

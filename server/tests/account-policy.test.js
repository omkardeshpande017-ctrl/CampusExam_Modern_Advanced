import test from "node:test";
import assert from "node:assert/strict";
import { isStrongPassword, roleCapacityMessage } from "../src/utils/account-policy.js";

test("strong password policy requires length and mixed character classes", () => {
  assert.equal(isStrongPassword("Campus@123"), true);
  assert.equal(isStrongPassword("campus@123"), false);
  assert.equal(isStrongPassword("Campus123"), false);
  assert.equal(isStrongPassword("Short@1"), false);
  assert.equal(isStrongPassword("A".repeat(129) + "a1!"), false);
});

test("account policy limits Admin accounts to two", () => {
  assert.equal(roleCapacityMessage("Admin", { adminCount: 0 }), null);
  assert.equal(roleCapacityMessage("Admin", { adminCount: 1 }), null);
  assert.match(roleCapacityMessage("Admin", { adminCount: 2 }), /only two/);
});

test("account policy allows only one HOD account", () => {
  assert.equal(roleCapacityMessage("HOD", { hodCount: 0 }), null);
  assert.match(roleCapacityMessage("HOD", { hodCount: 1 }), /Only one/);
});

test("ordinary roles have no singleton limit", () => {
  assert.equal(roleCapacityMessage("Teacher", { adminCount: 2, hodCount: 1 }), null);
  assert.equal(roleCapacityMessage("Student", { adminCount: 2, hodCount: 1 }), null);
});

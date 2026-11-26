import test from "node:test";
import assert from "node:assert/strict";
import { pagination } from "../src/utils/pagination.js";
test("pagination uses safe defaults", () =>
  assert.deepEqual(pagination({}), { page: 1, limit: 20, skip: 0 }));
test("pagination clamps limit and computes offset", () =>
  assert.deepEqual(pagination({ page: "3", limit: "500" }), { page: 3, limit: 100, skip: 200 }));
test("invalid values use defaults", () =>
  assert.deepEqual(pagination({ page: "-2", limit: "abc" }), { page: 1, limit: 20, skip: 0 }));

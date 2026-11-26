import test from "node:test";
import assert from "node:assert/strict";
import {
  intervalsOverlap,
  examInterval,
  calculateGrade,
  canTransitionExam,
} from "../src/utils/exam-operations.js";
test("interval overlap detects shared time but permits back-to-back bookings", () => {
  assert.equal(
    intervalsOverlap(
      "2026-10-15T09:00:00Z",
      "2026-10-15T10:00:00Z",
      "2026-10-15T09:30:00Z",
      "2026-10-15T10:30:00Z"
    ),
    true
  );
  assert.equal(
    intervalsOverlap(
      "2026-10-15T09:00:00Z",
      "2026-10-15T10:00:00Z",
      "2026-10-15T10:00:00Z",
      "2026-10-15T11:00:00Z"
    ),
    false
  );
});
test("exam interval validates time and duration", () => {
  assert.equal(examInterval("2026-10-15T09:00:00Z", 90).endsAt.toISOString(), "2026-10-15T10:30:00.000Z");
  assert.throws(() => examInterval("bad-date", 30), /valid start date/);
  assert.throws(() => examInterval("2026-10-15T09:00:00Z", 0), /valid start date/);
});
test("grade calculation validates marks and returns percentage/grade/pass state", () => {
  assert.deepEqual(calculateGrade(91, 100), { percentage: 91, grade: "O", passed: true });
  assert.equal(calculateGrade(65, 100).grade, "B+");
  assert.equal(calculateGrade(20, 100).passed, false);
  assert.throws(() => calculateGrade(101, 100), /between zero/);
});
test("exam lifecycle rejects skipped states", () => {
  assert.equal(canTransitionExam("Draft", "Scheduled"), true);
  assert.equal(canTransitionExam("Draft", "Published"), false);
  assert.equal(canTransitionExam("Completed", "Published"), true);
  assert.equal(canTransitionExam("Published", "Scheduled"), false);
});

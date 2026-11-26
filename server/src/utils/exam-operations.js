export function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  const a = [new Date(aStart).getTime(), new Date(aEnd).getTime()];
  const b = [new Date(bStart).getTime(), new Date(bEnd).getTime()];
  if (![...a, ...b].every(Number.isFinite) || a[1] <= a[0] || b[1] <= b[0]) return false;
  return a[0] < b[1] && b[0] < a[1];
}
export function examInterval(scheduledAt, durationMinutes) {
  const start = new Date(scheduledAt),
    duration = Number(durationMinutes);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(duration) || duration < 1 || duration > 600) {
    throw new TypeError("A valid start date and duration from 1 to 600 minutes are required.");
  }
  return { startsAt: start, endsAt: new Date(start.getTime() + duration * 60000) };
}
export function calculateGrade(marks, maxMarks) {
  const score = Number(marks),
    maximum = Number(maxMarks);
  if (!Number.isFinite(score) || !Number.isFinite(maximum) || maximum <= 0 || score < 0 || score > maximum)
    throw new RangeError("Marks must be between zero and the maximum marks.");
  const percentage = (score / maximum) * 100;
  const grade =
    percentage >= 90
      ? "O"
      : percentage >= 80
        ? "A+"
        : percentage >= 70
          ? "A"
          : percentage >= 60
            ? "B+"
            : percentage >= 50
              ? "B"
              : percentage >= 40
                ? "C"
                : "F";
  return { percentage: Math.round(percentage * 100) / 100, grade, passed: percentage >= 40 };
}
export const EXAM_STATUS_TRANSITIONS = Object.freeze({
  Draft: ["Scheduled"],
  Scheduled: ["Active", "Draft"],
  Active: ["Submitted", "Completed"],
  Submitted: ["Completed"],
  Completed: ["Published"],
  Published: [],
});
export function canTransitionExam(from, to) {
  return Boolean(EXAM_STATUS_TRANSITIONS[from]?.includes(to));
}

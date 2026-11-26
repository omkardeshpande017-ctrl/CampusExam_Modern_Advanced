import { RevaluationApplication, RevaluationWindow } from "../models/Revaluation.js";
export async function ensureApplicationWindow(windowId, now = new Date()) {
  const window = await RevaluationWindow.findById(windowId);
  if (!window || window.status !== "Open")
    throw Object.assign(new Error("Revaluation applications are not open"), { status: 409 });
  if (now < new Date(window.opensAt))
    throw Object.assign(new Error("Application window has not opened"), { status: 409 });
  if (now > new Date(window.deadline))
    throw Object.assign(new Error("Application deadline has passed"), { status: 409 });
  return window;
}
export async function applyForRevaluation({ studentId, examId, subject, reason, windowId }) {
  await ensureApplicationWindow(windowId);
  const duplicate = await RevaluationApplication.findOne({ student: studentId, exam: examId, subject });
  if (duplicate)
    throw Object.assign(new Error("A revaluation request already exists for this subject"), { status: 409 });
  return RevaluationApplication.create({
    student: studentId,
    exam: examId,
    subject,
    reason,
    status: "Pending",
  });
}

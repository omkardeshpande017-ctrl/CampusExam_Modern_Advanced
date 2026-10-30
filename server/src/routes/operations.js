import { Router } from "express";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import Exam from "../models/Exam.js";
import ExamAttempt from "../models/ExamAttempt.js";
import Result from "../models/Result.js";
import User from "../models/User.js";
import Question from "../models/Question.js";
import ExamPaperSubmission from "../models/ExamPaperSubmission.js";
import FacultyAssignment from "../models/FacultyAssignment.js";
import ExamHall from "../models/ExamHall.js";
import InvigilationAssignment from "../models/InvigilationAssignment.js";
import AuditLog from "../models/AuditLog.js";
import { pagination } from "../utils/pagination.js";
import { examInterval } from "../utils/exam-operations.js";
import { recordAudit } from "../services/audit.service.js";
const router = Router(); router.use(requireAuth);

router.get("/dashboard", async (req, res, next) => {
  try {
    const role = req.user.role;
    const examFilter = role === "Student" ? { status: { $in: ["Scheduled", "Active", "Completed", "Published"] } } : role === "Teacher" ? { assignedTeacher: req.user._id } : {};
    if (role === "HOD" && req.user.department) examFilter.department = req.user.department;
    const [exams, activeUsers, attempts, pendingPapers, pendingResults] = await Promise.all([
      Exam.countDocuments(examFilter), role === "Admin" ? User.countDocuments({ active: true }) : Promise.resolve(null),
      ExamAttempt.countDocuments(role === "Student" ? { student: req.user._id } : { status: { $in: ["In Progress", "Submitted"] } }),
      ["Admin", "HOD"].includes(role) ? ExamPaperSubmission.countDocuments({ status: { $in: ["Submitted", "Under Review", "Changes Requested"] } }) : Promise.resolve(null),
      ["Admin", "HOD", "Teacher"].includes(role) ? Result.countDocuments({ status: "Draft" }) : Promise.resolve(null)
    ]);
    res.json({ role, generatedAt: new Date().toISOString(), metrics: { exams, activeUsers, attempts, pendingPapers, pendingResults } });
  } catch (error) { next(error); }
});

router.get("/faculty", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const filter = { active: true, role: { $in: ["Teacher", "HOD"] } };
    if (req.user.role === "HOD" && req.user.department) filter.department = req.user.department;
    res.json(await User.find(filter).select("name email role department").sort({ name: 1 }).lean());
  } catch (e) { next(e); }
});
router.get("/halls", async (_req, res, next) => { try { res.json(await ExamHall.find().sort({ building: 1, code: 1 }).lean()); } catch (e) { next(e); } });
router.post("/halls", allowRoles("Admin"), async (req, res, next) => {
  try {
    const { code, name, building, capacity, floor = "", facilities = [], accessibilityNotes = "" } = req.body;
    if (!code?.trim() || !name?.trim() || !building?.trim() || !Number.isInteger(Number(capacity)) || Number(capacity) < 1) return res.status(400).json({ message: "Hall code, name, building and positive integer capacity are required." });
    const hall = await ExamHall.create({ code, name, building, capacity: Number(capacity), floor, facilities, accessibilityNotes });
    await recordAudit({ actorId: req.user._id, action: "HALL_CREATED", resourceType: "ExamHall", resourceId: hall._id, after: hall.toObject() }, req);
    res.status(201).json(hall);
  } catch (e) { if (e.code === 11000) return res.status(409).json({ message: "A hall with this code already exists." }); next(e); }
});
router.patch("/halls/:id", allowRoles("Admin"), async (req, res, next) => {
  try {
    const allowed = ["name", "building", "floor", "capacity", "facilities", "accessibilityNotes", "active"];
    const update = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
    const hall = await ExamHall.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true });
    if (!hall) return res.status(404).json({ message: "Exam hall not found." });
    await recordAudit({ actorId: req.user._id, action: "HALL_UPDATED", resourceType: "ExamHall", resourceId: hall._id, after: update }, req); res.json(hall);
  } catch (e) { next(e); }
});

router.get("/schedule/conflicts", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const { startsAt, durationMinutes, course, semester, section = "A", hallId, invigilatorIds = "" } = req.query;
    const interval = examInterval(startsAt, durationMinutes), ids = String(invigilatorIds).split(",").map(x => x.trim()).filter(Boolean);
    const [exams, hallAssignments, staffAssignments] = await Promise.all([
      Exam.find({ status: { $in: ["Scheduled", "Active"] }, scheduledAt: { $lt: interval.endsAt } }).select("title scheduledAt durationMinutes course semester section").lean(),
      hallId ? InvigilationAssignment.find({ hall: hallId, status: { $ne: "Released" }, startsAt: { $lt: interval.endsAt }, endsAt: { $gt: interval.startsAt } }).populate("exam", "title").lean() : [],
      ids.length ? InvigilationAssignment.find({ invigilator: { $in: ids }, status: { $ne: "Released" }, startsAt: { $lt: interval.endsAt }, endsAt: { $gt: interval.startsAt } }).populate("invigilator", "name").populate("exam", "title").lean() : []
    ]);
    const cohort = exams.filter(x => course && String(x.course || "") === String(course) && Number(x.semester) === Number(semester) && String(x.section || "A") === String(section) && new Date(x.scheduledAt) < interval.endsAt && new Date(x.scheduledAt).getTime() + Number(x.durationMinutes || 60) * 60000 > interval.startsAt.getTime()).map(x => ({ type: "COHORT", title: x.title, message: "The same cohort has an overlapping examination." }));
    const conflicts = [...cohort, ...hallAssignments.map(x => ({ type: "HALL", title: x.exam?.title, message: "The selected hall is already allocated during this time." })), ...staffAssignments.map(x => ({ type: "INVIGILATOR", name: x.invigilator?.name, title: x.exam?.title, message: "An invigilator has an overlapping assignment." }))];
    res.json({ interval, conflicts, conflictCount: conflicts.length });
  } catch (e) { if (e instanceof TypeError) return res.status(400).json({ message: e.message }); next(e); }
});

router.get("/invigilation", async (req, res, next) => {
  try {
    if (!["Admin", "HOD", "Teacher"].includes(req.user.role)) return res.status(403).json({ message: "Invigilation schedule is available to faculty only." });
    const filter = req.user.role === "Teacher" ? { invigilator: req.user._id } : {};
    res.json(await InvigilationAssignment.find(filter).populate("exam", "title scheduledAt durationMinutes").populate("invigilator", "name email department").populate("hall", "code name building capacity").sort({ startsAt: 1 }).limit(500).lean());
  } catch (e) { next(e); }
});
router.post("/invigilation", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const { examId, invigilatorId, hallId, candidateCount, notes = "" } = req.body;
    if (!examId || !invigilatorId || !hallId || !Number.isInteger(Number(candidateCount)) || Number(candidateCount) < 1) return res.status(400).json({ message: "Exam, invigilator, hall and candidate count are required." });
    const [exam, invigilator, hall] = await Promise.all([Exam.findById(examId), User.findOne({ _id: invigilatorId, role: { $in: ["Teacher", "HOD"] }, active: true }), ExamHall.findOne({ _id: hallId, active: true })]);
    if (!exam) return res.status(404).json({ message: "Exam not found." });
    if (!invigilator) return res.status(400).json({ message: "Select an active teacher or HOD." });
    if (!hall) return res.status(400).json({ message: "Select an active exam hall." });
    if (Number(candidateCount) > hall.capacity) return res.status(400).json({ message: `Candidate count exceeds hall capacity (${hall.capacity}).` });
    const interval = examInterval(exam.scheduledAt, exam.durationMinutes || 60);
    const [staffConflict, hallConflict] = await Promise.all([
      InvigilationAssignment.findOne({ invigilator: invigilator._id, status: { $ne: "Released" }, startsAt: { $lt: interval.endsAt }, endsAt: { $gt: interval.startsAt } }),
      InvigilationAssignment.findOne({ hall: hall._id, status: { $ne: "Released" }, startsAt: { $lt: interval.endsAt }, endsAt: { $gt: interval.startsAt } })
    ]);
    if (staffConflict) return res.status(409).json({ message: "This invigilator already has an overlapping assignment.", conflict: "INVIGILATOR" });
    if (hallConflict) return res.status(409).json({ message: "This hall already has an overlapping assignment.", conflict: "HALL" });
    const item = await InvigilationAssignment.create({ exam: exam._id, invigilator: invigilator._id, hall: hall._id, ...interval, candidateCount: Number(candidateCount), assignedBy: req.user._id, notes });
    await recordAudit({ actorId: req.user._id, action: "INVIGILATION_ASSIGNED", resourceType: "InvigilationAssignment", resourceId: item._id, after: item.toObject() }, req);
    res.status(201).json(await item.populate([{ path: "exam", select: "title scheduledAt durationMinutes" }, { path: "invigilator", select: "name email" }, { path: "hall", select: "code name building capacity" }]));
  } catch (e) { if (e.code === 11000) return res.status(409).json({ message: "This invigilator is already assigned to this exam." }); if (e instanceof TypeError) return res.status(400).json({ message: e.message }); next(e); }
});
router.patch("/invigilation/:id/release", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try { const item = await InvigilationAssignment.findByIdAndUpdate(req.params.id, { status: "Released" }, { new: true, runValidators: true }); if (!item) return res.status(404).json({ message: "Assignment not found." }); await recordAudit({ actorId: req.user._id, action: "INVIGILATION_RELEASED", resourceType: "InvigilationAssignment", resourceId: item._id, after: { status: item.status } }, req); res.json(item); }
  catch (e) { next(e); }
});

router.get("/exam-readiness/:examId", allowRoles("Admin", "HOD", "Teacher"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.examId).populate("paperSubmission").lean(); if (!exam) return res.status(404).json({ message: "Exam not found." });
    if (req.user.role === "Teacher" && String(exam.assignedTeacher || exam.paperSubmission?.teacher || "") !== String(req.user._id)) return res.status(403).json({ message: "You can only inspect readiness for examinations assigned to you." });
    if (req.user.role === "HOD" && req.user.department && String(exam.department || "") !== String(req.user.department)) return res.status(403).json({ message: "This examination is outside your department." });
    const [questionCount, invigilationCount, assignment] = await Promise.all([
      Question.countDocuments({ exam: exam._id }), InvigilationAssignment.countDocuments({ exam: exam._id, status: { $ne: "Released" } }),
      exam.assignedTeacher && exam.subject && exam.course ? FacultyAssignment.findOne({ teacher: exam.assignedTeacher, subject: exam.subject, course: exam.course, semester: exam.semester, section: exam.section || "A", active: true }) : Promise.resolve(null)
    ]);
    const checks = [
      { key: "paperApproved", label: "Question paper approved", passed: exam.paperSubmission?.status === "Approved" },
      { key: "facultyAssigned", label: "Allocated teacher linked", passed: Boolean(assignment) },
      { key: "questionsAvailable", label: "Question bank populated", passed: questionCount > 0 },
      { key: "invigilationPlanned", label: "Invigilator assigned", passed: invigilationCount > 0 }
    ];
    res.json({ examId: exam._id, title: exam.title, status: exam.status, ready: checks.every(x => x.passed), checks, questionCount, invigilationCount, checkedAt: new Date().toISOString() });
  } catch (e) { next(e); }
});
router.get("/audit", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query), filter = {};
    if (req.query.resourceType) filter.resourceType = String(req.query.resourceType).slice(0, 80);
    if (req.query.action) filter.action = String(req.query.action).slice(0, 80);
    const [items, total] = await Promise.all([AuditLog.find(filter).populate("actor", "name email role").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), AuditLog.countDocuments(filter)]);
    res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
  } catch (e) { next(e); }
});
export default router;

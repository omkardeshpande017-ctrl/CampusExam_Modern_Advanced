import { Router } from "express";
import { RevaluationWindow, RevaluationApplication } from "../models/Revaluation.js";
import Exam from "../models/Exam.js";
import Result from "../models/Result.js";
import User from "../models/User.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { calculateGrade } from "../utils/exam-operations.js";
import { recordAudit } from "../services/audit.service.js";
import { notifyUser } from "../services/notification.service.js";

const router = Router();
router.use(requireAuth);

router.get("/windows", async (req, res, next) => {
  try {
    const filter = req.user.role === "Student" ? { status: "Open" } : {};
    res.json(
      await RevaluationWindow.find(filter)
        .populate("exam", "title subject department")
        .sort({ createdAt: -1 })
        .lean()
    );
  } catch (e) {
    next(e);
  }
});

router.post("/windows", allowRoles("Admin"), async (req, res, next) => {
  try {
    const { title, exam, subjects = [], deadline, fee = 0 } = req.body;
    const opensAt = req.body.opensAt || req.body.startDate || new Date().toISOString();
    const status = ["Draft", "Open"].includes(req.body.status) ? req.body.status : "Open";
    if (!title || !deadline || new Date(deadline) <= new Date(opensAt)) {
      return res.status(400).json({ message: "Title and a valid opening/deadline range are required" });
    }
    const w = await RevaluationWindow.create({
      title,
      exam: exam || undefined,
      subjects,
      opensAt,
      deadline,
      fee,
      createdBy: req.user._id,
      status,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "REVALUATION_WINDOW_CREATED",
        resourceType: "RevaluationWindow",
        resourceId: w._id,
        after: { title: w.title, status: w.status },
      },
      req
    );
    res.status(201).json(w);
  } catch (e) {
    next(e);
  }
});

router.patch("/windows/:id/status", allowRoles("Admin"), async (req, res, next) => {
  try {
    if (!["Draft", "Open", "Paused", "Closed"].includes(req.body.status)) {
      return res.status(400).json({ message: "Invalid window status" });
    }
    const w = await RevaluationWindow.findByIdAndUpdate(
      req.params.id,
      { status: req.body.status },
      { new: true, runValidators: true }
    );
    if (!w) return res.status(404).json({ message: "Window not found" });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "REVALUATION_WINDOW_STATUS",
        resourceType: "RevaluationWindow",
        resourceId: w._id,
        after: { status: w.status },
      },
      req
    );
    res.json(w);
  } catch (e) {
    next(e);
  }
});

router.get("/applications", async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "Student") filter.student = req.user._id;
    else if (req.user.role === "Teacher") filter.reviewer = req.user._id;
    const apps = await RevaluationApplication.find(filter)
      .populate("student", "name email studentId department")
      .populate("exam", "title subject subjectCode department")
      .populate("reviewer", "name email")
      .populate("decidedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    const visible =
      req.user.role === "HOD" && req.user.department
        ? apps.filter(
            (a) =>
              !a.exam?.department || a.exam.department.toLowerCase() === req.user.department.toLowerCase()
          )
        : apps;
    res.json(visible);
  } catch (e) {
    next(e);
  }
});

router.post("/applications", allowRoles("Student"), async (req, res, next) => {
  try {
    const exam = req.body.exam || req.body.examId;
    const { subject, reason = "" } = req.body;
    if (!exam || !subject) return res.status(400).json({ message: "Exam and subject are required" });
    const result = await Result.findOne({
      student: req.user._id,
      exam,
      subject,
      status: { $in: ["Published", "Revised"] },
    }).sort({ version: -1 });
    if (!result) return res.status(400).json({ message: "A published result is required before applying" });
    const now = new Date();
    const win = await RevaluationWindow.findOne({
      status: "Open",
      opensAt: { $lte: now },
      deadline: { $gte: now },
      $or: [{ exam }, { exam: { $exists: false } }, { exam: null }],
    });
    if (!win) return res.status(400).json({ message: "There is no open revaluation window for this exam" });
    if (win.subjects?.length && !win.subjects.includes(subject)) {
      return res.status(400).json({ message: "This subject is not eligible for revaluation" });
    }
    const app = await RevaluationApplication.create({
      student: req.user._id,
      exam,
      subject,
      reason,
      originalMarks: result.marksObtained,
      maxMarks: result.maxMarks,
      history: [
        {
          action: "Submitted",
          actor: req.user._id,
          note: reason,
          marksSnapshot: result.marksObtained,
          timestamp: now,
        },
      ],
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "REVALUATION_APPLIED",
        resourceType: "RevaluationApplication",
        resourceId: app._id,
        after: { exam, subject },
      },
      req
    );
    res.status(201).json(app);
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "You have already applied for this subject" });
    next(e);
  }
});

router.patch("/applications/:id/assign-reviewer", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const reviewerId = req.body.reviewerId || req.body.assignedReviewer;
    const reviewer = await User.findOne({ _id: reviewerId, role: "Teacher", active: true });
    if (!reviewer) return res.status(400).json({ message: "Select an active Teacher as reviewer." });

    const app = await RevaluationApplication.findById(req.params.id).populate("exam");
    if (!app) return res.status(404).json({ message: "Application not found" });
    if (
      req.user.role === "HOD" &&
      req.user.department &&
      app.exam?.department &&
      app.exam.department !== req.user.department
    ) {
      return res.status(403).json({ message: "Application belongs to another department." });
    }

    app.reviewer = reviewer._id;
    app.status = "In Review";
    app.history = [
      ...(app.history || []),
      {
        action: "Reviewer Assigned",
        actor: req.user._id,
        note: `Assigned to ${reviewer.name}`,
        timestamp: new Date(),
      },
    ];
    await app.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "REVALUATION_REVIEWER_ASSIGNED",
        resourceType: "RevaluationApplication",
        resourceId: app._id,
        after: { reviewer: reviewer._id },
      },
      req
    );
    await notifyUser({
      recipient: reviewer._id,
      title: "Revaluation Review Assigned",
      message: `You have been assigned to review a revaluation application for ${app.exam?.title || app.subject}.`,
      type: "RevaluationReview",
      metadata: { applicationId: app._id },
    });
    res.json(await app.populate("reviewer", "name email"));
  } catch (e) {
    next(e);
  }
});

router.patch("/applications/:id/recommend", allowRoles("Teacher"), async (req, res, next) => {
  try {
    const app = await RevaluationApplication.findOne({ _id: req.params.id, reviewer: req.user._id });
    if (!app) return res.status(404).json({ message: "Assigned revaluation application not found" });
    const recMarks = Number(req.body.recommendedMarks);
    const maxM = Number(app.maxMarks || 100);
    if (!Number.isFinite(recMarks) || recMarks < 0 || recMarks > maxM) {
      return res.status(400).json({ message: `Recommended marks must be between 0 and ${maxM}.` });
    }
    app.recommendedMarks = recMarks;
    app.reviewerNote = String(req.body.reviewerNote || "")
      .trim()
      .slice(0, 1000);
    app.history = [
      ...(app.history || []),
      {
        action: "Reviewer Recommendation",
        actor: req.user._id,
        note: app.reviewerNote,
        marksSnapshot: recMarks,
        timestamp: new Date(),
      },
    ];
    await app.save();
    await recordAudit(
      {
        actorId: req.user._id,
        action: "REVALUATION_RECOMMENDED",
        resourceType: "RevaluationApplication",
        resourceId: app._id,
        after: { recommendedMarks: recMarks },
      },
      req
    );
    res.json(app);
  } catch (e) {
    next(e);
  }
});

router.patch("/applications/:id/decision", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const status = req.body.status;
    const decisionReason = req.body.decisionReason ?? req.body.resolutionNote ?? "";
    const revisedMarks = req.body.revisedMarks;
    if (!["Approved", "Rejected", "In Review", "Completed"].includes(status)) {
      return res.status(400).json({ message: "Invalid decision status" });
    }
    const app = await RevaluationApplication.findById(req.params.id).populate("exam");
    if (!app) return res.status(404).json({ message: "Application not found" });
    if (
      req.user.role === "HOD" &&
      req.user.department &&
      app.exam?.department &&
      app.exam.department !== req.user.department
    ) {
      return res.status(403).json({ message: "Application belongs to another department." });
    }

    const now = new Date();
    let newResult = null;
    if (
      (status === "Approved" || status === "Completed") &&
      revisedMarks !== undefined &&
      revisedMarks !== null &&
      revisedMarks !== ""
    ) {
      const marksNum = Number(revisedMarks);
      const latestResult = await Result.findOne({
        student: app.student,
        exam: app.exam?._id || app.exam,
        subject: app.subject,
      }).sort({ version: -1 });
      const maxM = Number(app.maxMarks || latestResult?.maxMarks || 100);
      if (!Number.isFinite(marksNum) || marksNum < 0 || marksNum > maxM) {
        return res.status(400).json({ message: `Revised marks must be between 0 and ${maxM}.` });
      }
      if (app.originalMarks === null && latestResult) app.originalMarks = latestResult.marksObtained;
      app.revisedMarks = marksNum;

      if (latestResult) {
        const g = calculateGrade(marksNum, maxM);
        newResult = await Result.create({
          student: app.student,
          exam: app.exam?._id || app.exam,
          attempt: latestResult.attempt,
          evaluation: latestResult.evaluation,
          subject: app.subject,
          marksObtained: marksNum,
          maxMarks: maxM,
          percentage: g.percentage,
          grade: g.grade,
          resultStatus: g.passed ? "Pass" : "Fail",
          status: "Revised",
          version: (latestResult.version || 1) + 1,
          previousVersion: latestResult._id,
          publishedAt: now,
          publishedBy: req.user._id,
          teacherFeedback: latestResult.teacherFeedback,
          structuredFeedback: latestResult.structuredFeedback,
          questionWiseMarks: latestResult.questionWiseMarks,
          publicationHistory: [
            {
              action: "revised",
              actor: req.user._id,
              note: `Revaluation decision: ${decisionReason}`,
              timestamp: now,
            },
          ],
        });
      }
    }

    app.status = status;
    app.decisionReason = String(decisionReason || "").trim();
    app.decidedBy = req.user._id;
    app.decidedAt = now;
    app.history = [
      ...(app.history || []),
      {
        action: `Decision: ${status}`,
        actor: req.user._id,
        note: app.decisionReason,
        marksSnapshot: app.revisedMarks ?? app.originalMarks,
        timestamp: now,
      },
    ];
    await app.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "REVALUATION_DECISION",
        resourceType: "RevaluationApplication",
        resourceId: app._id,
        after: { status, originalMarks: app.originalMarks, revisedMarks: app.revisedMarks },
      },
      req
    );
    await notifyUser({
      recipient: app.student,
      title: `Revaluation Update: ${status}`,
      message: `Your revaluation request for ${app.subject} is now ${status}.${app.revisedMarks !== null ? ` Revised marks: ${app.revisedMarks}.` : ""}${app.decisionReason ? ` Note: ${app.decisionReason}` : ""}`,
      type: "RevaluationDecision",
      metadata: { applicationId: app._id, status, revisedMarks: app.revisedMarks },
    });
    res.json({ application: app, revisedResult: newResult });
  } catch (e) {
    next(e);
  }
});

export default router;

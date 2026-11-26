import { Router } from "express";
import Question from "../models/Question.js";
import Exam from "../models/Exam.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { recordAudit } from "../services/audit.service.js";

const router = Router();
router.use(requireAuth);

const VALID_TYPES = ["MCQ", "MULTI_SELECT", "SHORT_ANSWER", "DESCRIPTIVE", "PROGRAMMING", "MATHEMATICAL"];

router.get("/", allowRoles("Admin", "HOD", "Teacher"), async (req, res, next) => {
  try {
    const filter = { active: { $ne: false } };
    if (req.user.role === "Teacher") filter.createdBy = req.user._id;
    if (req.query.subject)
      filter.subject = new RegExp(
        String(req.query.subject)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
    if (req.query.semester) filter.semester = Number(req.query.semester);
    if (req.query.examType) filter.examType = String(req.query.examType);
    if (req.query.type) filter.type = String(req.query.type);
    if (req.query.difficulty) filter.difficulty = String(req.query.difficulty);
    if (req.query.unit)
      filter.unit = new RegExp(
        String(req.query.unit)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
    if (req.query.exam) filter.exam = req.query.exam;
    if (req.query.search) {
      const rx = new RegExp(
        String(req.query.search)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      filter.$or = [{ prompt: rx }, { topic: rx }, { unit: rx }, { subject: rx }];
    }

    const items = await Question.find(filter)
      .select("-answerKey")
      .populate("exam", "title status")
      .populate("createdBy", "name role")
      .sort({ updatedAt: -1, position: 1 })
      .limit(400)
      .lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.post("/", allowRoles("Admin", "Teacher"), async (req, res, next) => {
  try {
    const {
      exam = null,
      subjectRef = null,
      subject,
      semester = null,
      examType = "",
      unit = "",
      topic = "",
      instructions = "",
      prompt,
      type,
      marks,
      options = [],
      answerKey,
      difficulty = "MEDIUM",
      rubric = [],
      position = 0,
    } = req.body;

    const resolvedMarks = req.body.marks ?? req.body.maxMarks;
    if (
      !subject?.trim() ||
      !prompt?.trim() ||
      !VALID_TYPES.includes(type) ||
      !Number.isFinite(Number(resolvedMarks)) ||
      Number(resolvedMarks) <= 0
    ) {
      return res
        .status(400)
        .json({ message: "Provide valid subject, question text, type and positive marks" });
    }

    const dup = await Question.exists({
      subject: subject.trim(),
      exam: exam || null,
      prompt: prompt.trim(),
      active: { $ne: false },
    });
    if (dup) {
      return res
        .status(409)
        .json({ message: "An identical question already exists in this subject/exam bank." });
    }

    const item = await Question.create({
      exam: exam || null,
      subjectRef: subjectRef || null,
      subject: subject.trim(),
      semester: semester ? Number(semester) : null,
      examType,
      unit,
      topic,
      instructions,
      createdBy: req.user._id,
      prompt: prompt.trim(),
      type,
      marks: Number(resolvedMarks),
      options,
      answerKey,
      difficulty,
      rubric,
      position: Number(position) || 0,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "QUESTION_CREATED",
        resourceType: "Question",
        resourceId: item._id,
        after: { subject: item.subject, type: item.type, marks: item.marks },
      },
      req
    );
    res.status(201).json(await Question.findById(item._id).select("-answerKey"));
  } catch (e) {
    next(e);
  }
});

router.get("/exam/:examId", allowRoles("Admin", "HOD", "Teacher"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.examId);
    if (!exam) return res.status(404).json({ message: "Exam not found" });
    const filter = { exam: exam._id, active: { $ne: false } };
    if (req.user.role === "Teacher") filter.createdBy = req.user._id;
    const items = await Question.find(filter).select("-answerKey").sort({ position: 1 }).limit(300).lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.post("/exam/:examId", allowRoles("Admin", "Teacher"), async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.examId);
    if (!exam) return res.status(404).json({ message: "Exam not found" });
    const {
      prompt,
      type,
      marks,
      subject,
      options = [],
      answerKey,
      difficulty = "MEDIUM",
      rubric = [],
      unit = "",
      topic = "",
      instructions = "",
    } = req.body;
    if (
      !prompt?.trim() ||
      !VALID_TYPES.includes(type) ||
      !Number.isFinite(Number(marks)) ||
      Number(marks) <= 0
    ) {
      return res.status(400).json({ message: "Provide valid question text, type and positive marks" });
    }
    const item = await Question.create({
      exam: exam._id,
      createdBy: req.user._id,
      prompt: prompt.trim(),
      type,
      marks: Number(marks),
      subject: subject || exam.subject,
      unit,
      topic,
      instructions,
      options,
      answerKey,
      difficulty,
      rubric,
      position: Number(req.body.position) || 0,
    });
    res.status(201).json(await Question.findById(item._id).select("-answerKey"));
  } catch (e) {
    next(e);
  }
});

router.post("/build-paper", allowRoles("Admin", "Teacher"), async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body.questionIds) ? req.body.questionIds : [];
    if (!ids.length) return res.status(400).json({ message: "Select at least one question." });
    const questions = await Question.find({ _id: { $in: ids }, active: { $ne: false } })
      .select("-answerKey")
      .lean();
    const byId = new Map(questions.map((q) => [String(q._id), q]));
    const ordered = ids.map((id) => byId.get(String(id))).filter(Boolean);
    const totalMarks = ordered.reduce((s, q) => s + Number(q.marks || 0), 0);
    const lines = [
      "PART A — Official Questions",
      ...ordered.map((q, i) => `${i + 1}. ${q.prompt} (${q.marks} marks)`),
    ];
    const paperText = lines.join("\n");
    res.json({
      paperText,
      compiledPaperText: paperText,
      totalMarks,
      count: ordered.length,
      questionCount: ordered.length,
      questions: ordered,
    });
  } catch (e) {
    next(e);
  }
});

router.patch("/:id", allowRoles("Admin", "Teacher"), async (req, res, next) => {
  try {
    const filter = { _id: req.params.id };
    if (req.user.role === "Teacher") filter.createdBy = req.user._id;
    const existing = await Question.findOne(filter);
    if (!existing) return res.status(404).json({ message: "Question not found" });

    if (existing.exam) {
      const ex = await Exam.findById(existing.exam).select("status").lean();
      if (ex && ["Active", "Submitted", "Completed", "Published"].includes(ex.status)) {
        return res
          .status(409)
          .json({ message: "Cannot modify questions belonging to an active or completed examination." });
      }
    }

    const allowed = [
      "prompt",
      "type",
      "marks",
      "subject",
      "semester",
      "examType",
      "unit",
      "topic",
      "instructions",
      "options",
      "difficulty",
      "rubric",
      "position",
    ];
    const update = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    if (update.marks === undefined && req.body.maxMarks !== undefined)
      update.marks = Number(req.body.maxMarks);
    const item = await Question.findOneAndUpdate(
      filter,
      { $set: update, $inc: { version: 1 } },
      { new: true, runValidators: true }
    ).select("-answerKey");
    await recordAudit(
      {
        actorId: req.user._id,
        action: "QUESTION_UPDATED",
        resourceType: "Question",
        resourceId: item._id,
        after: { version: item.version },
      },
      req
    );
    res.json(item);
  } catch (e) {
    next(e);
  }
});

router.delete("/:id", allowRoles("Admin", "Teacher"), async (req, res, next) => {
  try {
    const filter = { _id: req.params.id };
    if (req.user.role === "Teacher") filter.createdBy = req.user._id;
    const existing = await Question.findOne(filter);
    if (!existing) return res.status(404).json({ message: "Question not found" });
    if (existing.exam) {
      const ex = await Exam.findById(existing.exam).select("status").lean();
      if (ex && ["Active", "Submitted", "Completed", "Published"].includes(ex.status)) {
        return res
          .status(409)
          .json({ message: "Cannot delete questions belonging to an active or completed examination." });
      }
    }
    await Question.deleteOne({ _id: existing._id });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "QUESTION_DELETED",
        resourceType: "Question",
        resourceId: existing._id,
      },
      req
    );
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

export default router;

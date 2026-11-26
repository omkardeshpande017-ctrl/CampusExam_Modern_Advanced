import { Router } from "express";
import ExamPaperSubmission from "../models/ExamPaperSubmission.js";
import FacultyAssignment from "../models/FacultyAssignment.js";
import Department from "../models/Department.js";
import Course from "../models/Course.js";
import User from "../models/User.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { recordAudit } from "../services/audit.service.js";
import { notifyMany, notifyUser } from "../services/notification.service.js";

const router = Router();
router.use(requireAuth, allowRoles("Admin", "HOD", "Teacher"));

async function getHodDepartmentCourseIds(user) {
  if (!user.department) return [];
  const dept = await Department.findOne({ name: { $regex: String(user.department), $options: "i" } }).lean();
  if (!dept) return [];
  const courses = await Course.find({ department: dept._id }).select("_id").lean();
  return courses.map((c) => c._id);
}

router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "Teacher") {
      filter.teacher = req.user._id;
    } else if (req.user.role === "HOD" && req.user.department) {
      const courseIds = await getHodDepartmentCourseIds(req.user);
      filter.course = { $in: courseIds };
    }
    if (req.query.status) filter.status = String(req.query.status);

    const items = await ExamPaperSubmission.find(filter)
      .populate("teacher", "name email department")
      .populate("subject", "name code maxMarks passMarks")
      .populate({
        path: "course",
        select: "name code department",
        populate: { path: "department", select: "name code" },
      })
      .populate("reviewer", "name role")
      .sort({ updatedAt: -1 })
      .limit(300)
      .lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.post("/", allowRoles("Teacher"), async (req, res, next) => {
  try {
    const {
      subject,
      course,
      semester,
      section = "A",
      examTitle,
      examType = "Internal Assessment",
      durationMinutes = 60,
      maxMarks = 30,
      instructions = "",
      paperText = "",
      attachmentUrl = "",
      status = "Submitted",
    } = req.body;
    if (!subject || !course || !semester || !examTitle?.trim()) {
      return res.status(400).json({ message: "Subject, course, semester and exam title are required" });
    }
    const assignment = await FacultyAssignment.findOne({
      teacher: req.user._id,
      subject,
      course,
      semester: Number(semester),
      section: String(section || "A").toUpperCase(),
      active: true,
    });
    if (!assignment) {
      return res
        .status(403)
        .json({ message: "You can submit papers only for subjects assigned to you by Admin" });
    }
    if (!paperText.trim() && !attachmentUrl.trim()) {
      return res.status(400).json({ message: "Add paper text or provide a securely hosted attachment URL" });
    }
    if (!Number.isFinite(Number(maxMarks)) || Number(maxMarks) < 1 || Number(maxMarks) > 1000) {
      return res.status(400).json({ message: "Maximum marks must be between 1 and 1000" });
    }

    const finalStatus = status === "Draft" ? "Draft" : "Submitted";
    const item = await ExamPaperSubmission.create({
      teacher: req.user._id,
      subject,
      course,
      semester: Number(semester),
      section: String(section || "A").toUpperCase(),
      examTitle: examTitle.trim(),
      examType,
      durationMinutes: Number(durationMinutes),
      maxMarks: Number(maxMarks),
      instructions,
      paperText,
      attachmentUrl,
      status: finalStatus,
    });

    await recordAudit(
      {
        actorId: req.user._id,
        action: "PAPER_SUBMITTED",
        resourceType: "ExamPaperSubmission",
        resourceId: item._id,
        after: { examTitle: item.examTitle, status: finalStatus },
      },
      req
    );
    if (finalStatus === "Submitted") {
      const reviewers = await User.find({ role: { $in: ["Admin", "HOD"] }, active: true })
        .select("_id")
        .lean();
      await notifyMany(
        reviewers.map((r) => r._id),
        {
          title: "Question Paper Submitted for Review",
          message: `${req.user.name} submitted "${item.examTitle}" (${item.examType}, ${item.maxMarks} marks).`,
          type: "PaperSubmission",
          metadata: { paperId: item._id },
        }
      );
    }
    res.status(201).json(item);
  } catch (e) {
    next(e);
  }
});

router.patch("/:id", allowRoles("Teacher"), async (req, res, next) => {
  try {
    const item = await ExamPaperSubmission.findOne({ _id: req.params.id, teacher: req.user._id });
    if (!item) return res.status(404).json({ message: "Paper submission not found" });
    if (!["Draft", "Changes Requested"].includes(item.status)) {
      return res.status(409).json({ message: "Only Draft or Changes Requested papers can be edited." });
    }
    const allowed = [
      "examTitle",
      "examType",
      "durationMinutes",
      "maxMarks",
      "instructions",
      "paperText",
      "attachmentUrl",
      "status",
    ];
    for (const k of allowed) {
      if (req.body[k] !== undefined) item[k] = req.body[k];
    }
    item.status = req.body.status === "Draft" ? "Draft" : "Submitted";
    item.version = (item.version || 1) + 1;
    await item.save();
    await recordAudit(
      {
        actorId: req.user._id,
        action: "PAPER_RESUBMITTED",
        resourceType: "ExamPaperSubmission",
        resourceId: item._id,
        after: { version: item.version, status: item.status },
      },
      req
    );
    res.json(item);
  } catch (e) {
    next(e);
  }
});

router.patch("/:id/review", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const { status, reviewNote = "" } = req.body;
    if (!["Under Review", "Approved", "Changes Requested", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Invalid review status" });
    }
    if (["Rejected", "Changes Requested"].includes(status) && !String(reviewNote || "").trim()) {
      return res.status(400).json({ message: `Provide review notes when marking a paper as ${status}.` });
    }

    const existing = await ExamPaperSubmission.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: "Paper submission not found" });

    if (req.user.role === "HOD" && req.user.department) {
      const allowedCourses = (await getHodDepartmentCourseIds(req.user)).map(String);
      if (!allowedCourses.includes(String(existing.course))) {
        return res.status(403).json({ message: "You can only review papers belonging to your department." });
      }
    }

    const prevStatus = existing.status;
    existing.status = status;
    existing.reviewer = req.user._id;
    existing.reviewNote = String(reviewNote || "").trim();
    existing.reviewedAt = new Date();
    await existing.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "PAPER_REVIEWED",
        resourceType: "ExamPaperSubmission",
        resourceId: existing._id,
        before: { status: prevStatus },
        after: { status, reviewNote: existing.reviewNote },
      },
      req
    );
    await notifyUser({
      recipient: existing.teacher,
      title: `Question Paper ${status}`,
      message: `Your paper "${existing.examTitle}" was marked ${status} by ${req.user.name}.${existing.reviewNote ? ` Note: ${existing.reviewNote}` : ""}`,
      type: "PaperReview",
      metadata: { paperId: existing._id, status },
    });

    res.json(
      await existing.populate([
        { path: "teacher", select: "name email" },
        { path: "subject", select: "name code" },
      ])
    );
  } catch (e) {
    next(e);
  }
});

export default router;

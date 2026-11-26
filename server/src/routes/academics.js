import { Router } from "express";
import Department from "../models/Department.js";
import Course from "../models/Course.js";
import Subject from "../models/Subject.js";
import User from "../models/User.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { pagination } from "../utils/pagination.js";
import { recordAudit } from "../services/audit.service.js";

const router = Router();
router.use(requireAuth);

// --- DEPARTMENTS ---
router.get("/departments", async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = {};
    if (req.query.active !== undefined) filter.active = req.query.active === "true";
    const [items, total] = await Promise.all([
      Department.find(filter)
        .populate("hod", "name email role")
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Department.countDocuments(filter),
    ]);
    res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
  } catch (e) {
    next(e);
  }
});

router.post("/departments", allowRoles("Admin"), async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const code = String(req.body.code || "")
      .trim()
      .toUpperCase();
    const hod = req.body.hod || null;
    if (!name || !code) return res.status(400).json({ message: "Department name and code are required." });
    if (hod) {
      const hodUser = await User.findOne({ _id: hod, role: { $in: ["HOD", "Teacher"] }, active: true });
      if (!hodUser)
        return res.status(400).json({ message: "Selected HOD must be an active HOD or faculty member." });
    }
    const item = await Department.create({ name, code, hod, active: req.body.active !== false });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "DEPARTMENT_CREATED",
        resourceType: "Department",
        resourceId: item._id,
        after: item.toObject(),
      },
      req
    );
    res.status(201).json(await item.populate("hod", "name email role"));
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "A department with this code already exists." });
    next(e);
  }
});

router.patch("/departments/:id", allowRoles("Admin"), async (req, res, next) => {
  try {
    const allowed = ["name", "code", "hod", "active"];
    const update = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    if (update.code) update.code = String(update.code).trim().toUpperCase();
    if (update.hod) {
      const hodUser = await User.findOne({
        _id: update.hod,
        role: { $in: ["HOD", "Teacher"] },
        active: true,
      });
      if (!hodUser)
        return res.status(400).json({ message: "Selected HOD must be an active HOD or faculty member." });
    } else if (update.hod === "") {
      update.hod = null;
    }
    const item = await Department.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    ).populate("hod", "name email role");
    if (!item) return res.status(404).json({ message: "Department not found" });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "DEPARTMENT_UPDATED",
        resourceType: "Department",
        resourceId: item._id,
        after: update,
      },
      req
    );
    res.json(item);
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "A department with this code already exists." });
    next(e);
  }
});

// --- COURSES (with Semesters & Sections config) ---
router.get("/courses", async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = {};
    if (req.query.department) filter.department = req.query.department;
    if (req.query.active !== undefined) filter.active = req.query.active === "true";
    const [items, total] = await Promise.all([
      Course.find(filter)
        .populate("department", "name code")
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Course.countDocuments(filter),
    ]);
    res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
  } catch (e) {
    next(e);
  }
});

router.post("/courses", allowRoles("Admin"), async (req, res, next) => {
  try {
    const {
      name,
      code,
      degreeType = "B.E.",
      department,
      durationSemesters = 8,
      semesterConfigs,
      sectionConfigs,
    } = req.body;
    if (!name?.trim() || !code?.trim() || !department) {
      return res.status(400).json({ message: "Course name, code and department are required." });
    }
    const dept = await Department.findById(department);
    if (!dept) return res.status(400).json({ message: "Selected department does not exist." });
    const dur = Number(durationSemesters);
    if (!Number.isInteger(dur) || dur < 1 || dur > 16) {
      return res.status(400).json({ message: "Course duration must be between 1 and 16 semesters." });
    }

    const defaultSems = Array.isArray(semesterConfigs)
      ? semesterConfigs
      : Array.from({ length: dur }, (_, i) => ({ semester: i + 1, academicYear: "2026-27", active: true }));
    const defaultSecs = Array.isArray(sectionConfigs)
      ? sectionConfigs
      : Array.from({ length: dur }, (_, i) => ({ semester: i + 1, name: "A", capacity: 60, active: true }));

    const item = await Course.create({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      degreeType: String(degreeType || "B.E.").trim(),
      department,
      durationSemesters: dur,
      semesterConfigs: defaultSems,
      sectionConfigs: defaultSecs,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "COURSE_CREATED",
        resourceType: "Course",
        resourceId: item._id,
        after: { name: item.name, code: item.code },
      },
      req
    );
    res.status(201).json(await item.populate("department", "name code"));
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ message: "A course with this code already exists." });
    next(e);
  }
});

router.patch("/courses/:id", allowRoles("Admin"), async (req, res, next) => {
  try {
    const allowed = [
      "name",
      "code",
      "degreeType",
      "department",
      "durationSemesters",
      "semesterConfigs",
      "sectionConfigs",
      "active",
    ];
    const update = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    if (update.code) update.code = String(update.code).trim().toUpperCase();
    if (update.department && !(await Department.exists({ _id: update.department }))) {
      return res.status(400).json({ message: "Selected department does not exist." });
    }
    const item = await Course.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    ).populate("department", "name code");
    if (!item) return res.status(404).json({ message: "Course not found" });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "COURSE_UPDATED",
        resourceType: "Course",
        resourceId: item._id,
        after: update,
      },
      req
    );
    res.json(item);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ message: "A course with this code already exists." });
    next(e);
  }
});

// --- SUBJECTS ---
router.get("/subjects", async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = {};
    if (req.query.course) filter.course = req.query.course;
    if (req.query.semester) filter.semester = Number(req.query.semester);
    if (req.query.active !== undefined) filter.active = req.query.active === "true";
    const [items, total] = await Promise.all([
      Subject.find(filter)
        .populate({
          path: "course",
          select: "name code department",
          populate: { path: "department", select: "name code" },
        })
        .sort({ semester: 1, name: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Subject.countDocuments(filter),
    ]);
    res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
  } catch (e) {
    next(e);
  }
});

router.post("/subjects", allowRoles("Admin"), async (req, res, next) => {
  try {
    const { name, code, course, semester, credits = 3, maxMarks = 100, passMarks = 35, examTypes } = req.body;
    if (!name?.trim() || !code?.trim() || !course || !semester) {
      return res.status(400).json({ message: "Subject name, code, course and semester are required." });
    }
    const courseDoc = await Course.findById(course);
    if (!courseDoc) return res.status(400).json({ message: "Selected course does not exist." });
    const sem = Number(semester);
    if (!Number.isInteger(sem) || sem < 1 || sem > courseDoc.durationSemesters) {
      return res.status(400).json({
        message: `Semester must be between 1 and ${courseDoc.durationSemesters} for ${courseDoc.code}.`,
      });
    }
    if (Number(passMarks) > Number(maxMarks)) {
      return res.status(400).json({ message: "Pass marks cannot exceed maximum marks." });
    }

    const item = await Subject.create({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      course,
      semester: sem,
      credits: Number(credits),
      maxMarks: Number(maxMarks),
      passMarks: Number(passMarks),
      examTypes: Array.isArray(examTypes) && examTypes.length ? examTypes : undefined,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "SUBJECT_CREATED",
        resourceType: "Subject",
        resourceId: item._id,
        after: { name: item.name, code: item.code, semester: sem },
      },
      req
    );
    res.status(201).json(await item.populate("course", "name code"));
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "Subject code already exists in this course." });
    next(e);
  }
});

router.patch("/subjects/:id", allowRoles("Admin"), async (req, res, next) => {
  try {
    const allowed = [
      "name",
      "code",
      "course",
      "semester",
      "credits",
      "maxMarks",
      "passMarks",
      "examTypes",
      "active",
    ];
    const update = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    if (update.code) update.code = String(update.code).trim().toUpperCase();
    const existing = await Subject.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: "Subject not found" });

    const targetCourseId = update.course || existing.course;
    const courseDoc = await Course.findById(targetCourseId);
    if (!courseDoc) return res.status(400).json({ message: "Selected course does not exist." });
    const targetSem = Number(update.semester ?? existing.semester);
    if (targetSem < 1 || targetSem > courseDoc.durationSemesters) {
      return res
        .status(400)
        .json({ message: `Semester must be between 1 and ${courseDoc.durationSemesters}.` });
    }
    const maxM = Number(update.maxMarks ?? existing.maxMarks);
    const passM = Number(update.passMarks ?? existing.passMarks);
    if (passM > maxM) return res.status(400).json({ message: "Pass marks cannot exceed maximum marks." });

    const item = await Subject.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    ).populate("course", "name code");
    await recordAudit(
      {
        actorId: req.user._id,
        action: "SUBJECT_UPDATED",
        resourceType: "Subject",
        resourceId: item._id,
        after: update,
      },
      req
    );
    res.json(item);
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "Subject code already exists in this course." });
    next(e);
  }
});

export default router;

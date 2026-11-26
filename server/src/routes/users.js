import mongoose from "mongoose";
import { Router } from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Course from "../models/Course.js";
import RegistrationRequest from "../models/RegistrationRequest.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { recordAudit } from "../services/audit.service.js";
import { isStrongPassword, roleCapacityMessage } from "../utils/account-policy.js";

async function resolveCourseId(value) {
  if (!value) return null;
  if (mongoose.Types.ObjectId.isValid(value)) return value;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const found = await Course.findOne({ $or: [{ code: trimmed.toUpperCase() }, { name: trimmed }] })
    .select("_id")
    .lean();
  return found ? found._id : null;
}

function parseCsvTextToRows(csvText = "") {
  const lines = String(csvText)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const vals = line.split(",").map((v) => v.trim());
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? "";
    });
    return row;
  });
}

const router = Router();
router.use(requireAuth, allowRoles("Admin"));
const safeFields =
  "name email studentId role department course semester section academicYear active createdAt";
const validRoles = ["Admin", "HOD", "Teacher", "Student"];

async function checkRoleCapacity(role, excludeId = null) {
  if (role === "Admin") {
    const filter = { role: "Admin" };
    if (excludeId) filter._id = { $ne: excludeId };
    const message = roleCapacityMessage(role, { adminCount: await User.countDocuments(filter) });
    if (message) return message;
  }
  if (role === "HOD") {
    const filter = { role: "HOD" };
    if (excludeId) filter._id = { $ne: excludeId };
    const message = roleCapacityMessage(role, { hodCount: await User.countDocuments(filter) });
    if (message) return message;
  }
  return null;
}

router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.role && validRoles.includes(req.query.role)) filter.role = req.query.role;
    if (req.query.active !== undefined) filter.active = req.query.active === "true";
    if (req.query.department) filter.department = String(req.query.department).trim();
    if (req.query.search) {
      const rx = new RegExp(
        String(req.query.search)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      filter.$or = [{ name: rx }, { email: rx }, { studentId: rx }];
    }
    const items = await User.find(filter)
      .select(safeFields)
      .populate("course", "name code")
      .sort({ role: 1, name: 1 })
      .limit(500)
      .lean();
    res.json({ items, total: items.length });
  } catch (e) {
    next(e);
  }
});

router.get("/export.csv", async (_req, res, next) => {
  try {
    const users = await User.find()
      .select(safeFields)
      .populate("course", "code")
      .sort({ role: 1, name: 1 })
      .limit(5000)
      .lean();
    const esc = (v) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const rows = [
      [
        "Name",
        "Email",
        "Student ID",
        "Role",
        "Department",
        "Course",
        "Semester",
        "Section",
        "Academic Year",
        "Active",
      ],
      ...users.map((u) => [
        u.name,
        u.email,
        u.studentId || "",
        u.role,
        u.department || "",
        u.course?.code || "",
        u.semester || "",
        u.section || "",
        u.academicYear || "",
        u.active ? "Active" : "Inactive",
      ]),
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="campusexam-users.csv"');
    res.send(rows.map((r) => r.map(esc).join(",")).join("\n"));
  } catch (e) {
    next(e);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");
    const role = String(req.body.role || "");
    const department = String(req.body.department || "").trim();
    const studentId = String(req.body.studentId || "")
      .trim()
      .toUpperCase();
    const course = await resolveCourseId(req.body.course);
    if (req.body.course && !course)
      return res.status(400).json({ message: "Selected course was not found." });
    const semester = req.body.semester ? Number(req.body.semester) : null;
    const section = String(req.body.section || "A")
      .trim()
      .toUpperCase();
    const academicYear = String(req.body.academicYear || "2026-27").trim();

    if (name.length < 2 || name.length > 120)
      return res.status(400).json({ message: "Name must contain 2–120 characters." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return res.status(400).json({ message: "Enter a valid email address." });
    if (!validRoles.includes(role)) return res.status(400).json({ message: "Select a valid role." });
    if (!isStrongPassword(password))
      return res.status(400).json({
        message:
          "Password must be 10–128 characters and include uppercase, lowercase, a number and a symbol.",
      });
    if (await User.exists({ email }))
      return res.status(409).json({ message: "An account with this email already exists." });
    if (studentId && (await User.exists({ studentId })))
      return res.status(409).json({ message: "An account with this Student ID already exists." });
    if (await RegistrationRequest.exists({ email, status: "Pending" }))
      return res.status(409).json({ message: "A registration request for this email is already pending." });
    const capacityError = await checkRoleCapacity(role);
    if (capacityError) return res.status(409).json({ message: capacityError });

    const user = await User.create({
      name,
      email,
      studentId,
      passwordHash: await bcrypt.hash(password, 12),
      role,
      department,
      course,
      semester,
      section,
      academicYear,
      active: true,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "USER_CREATED",
        resourceType: "User",
        resourceId: user._id,
        after: { name, email, role, department, studentId },
      },
      req
    );
    res.status(201).json({
      message: `${role} account created successfully.`,
      user: await User.findById(user._id).select(safeFields).populate("course", "name code").lean(),
    });
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({
        message: e.keyPattern?.role ? "Only one HOD account is allowed." : "Duplicate email or Student ID.",
      });
    next(e);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found." });

    const before = {
      role: user.role,
      department: user.department,
      course: user.course,
      semester: user.semester,
      section: user.section,
    };
    const name = req.body.name !== undefined ? String(req.body.name).trim() : user.name;
    const role = req.body.role !== undefined ? String(req.body.role) : user.role;
    const department =
      req.body.department !== undefined ? String(req.body.department).trim() : user.department;
    const studentId =
      req.body.studentId !== undefined ? String(req.body.studentId).trim().toUpperCase() : user.studentId;
    const course = req.body.course !== undefined ? await resolveCourseId(req.body.course) : user.course;
    const semester =
      req.body.semester !== undefined
        ? req.body.semester
          ? Number(req.body.semester)
          : null
        : user.semester;
    const section =
      req.body.section !== undefined
        ? String(req.body.section || "A")
            .trim()
            .toUpperCase()
        : user.section;
    const academicYear =
      req.body.academicYear !== undefined
        ? String(req.body.academicYear || "2026-27").trim()
        : user.academicYear;

    if (name.length < 2 || name.length > 120)
      return res.status(400).json({ message: "Name must contain 2–120 characters." });
    if (!validRoles.includes(role)) return res.status(400).json({ message: "Invalid role." });
    if (String(user._id) === String(req.user._id) && role !== user.role) {
      return res.status(400).json({ message: "You cannot change your own role." });
    }
    if (role !== user.role) {
      const capErr = await checkRoleCapacity(role, user._id);
      if (capErr) return res.status(409).json({ message: capErr });
    }
    if (studentId && (await User.exists({ studentId, _id: { $ne: user._id } }))) {
      return res.status(409).json({ message: "This Student ID is already assigned to another user." });
    }

    user.name = name;
    user.role = role;
    user.department = department;
    user.studentId = studentId;
    user.course = course;
    user.semester = semester;
    user.section = section;
    user.academicYear = academicYear;
    await user.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: before.role !== role ? "USER_ROLE_CHANGED" : "USER_UPDATED",
        resourceType: "User",
        resourceId: user._id,
        before,
        after: { role, department, course, semester, section, studentId },
      },
      req
    );
    res.json({
      message: "User updated successfully.",
      user: await User.findById(user._id).select(safeFields).populate("course", "name code").lean(),
    });
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "Duplicate Student ID or role limit reached." });
    next(e);
  }
});

router.post("/:id/reset-password", async (req, res, next) => {
  try {
    const newPassword = String(req.body.password || "");
    if (!isStrongPassword(newPassword)) {
      return res.status(400).json({
        message:
          "Password must be 10–128 characters and include uppercase, lowercase, a number and a symbol.",
      });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found." });
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "USER_CREDENTIALS_RESET",
        resourceType: "User",
        resourceId: user._id,
        after: { tokenVersion: user.tokenVersion },
      },
      req
    );
    res.json({ message: "Credentials reset securely. Existing user sessions have been invalidated." });
  } catch (e) {
    next(e);
  }
});

router.post("/import-csv", async (req, res, next) => {
  try {
    const rawRows = Array.isArray(req.body.rows)
      ? req.body.rows
      : req.body.csvText
        ? parseCsvTextToRows(req.body.csvText)
        : [];
    const rows = rawRows.slice(0, 500);
    const dryRun = Boolean(req.body.dryRun);
    if (!rows.length) return res.status(400).json({ message: "Provide at least one row to import." });

    const [existingUsers, courses] = await Promise.all([
      User.find().select("email studentId role").lean(),
      Course.find().select("_id code name").lean(),
    ]);
    const existingEmails = new Set(existingUsers.map((u) => u.email.toLowerCase()));
    const existingIds = new Set(existingUsers.map((u) => u.studentId).filter(Boolean));
    const courseByKey = new Map();
    courses.forEach((c) => {
      if (c.code) courseByKey.set(c.code.toUpperCase(), c._id);
      if (c.name) courseByKey.set(c.name.toUpperCase(), c._id);
    });

    let adminCount = existingUsers.filter((u) => u.role === "Admin").length;
    let hodCount = existingUsers.filter((u) => u.role === "HOD").length;

    const seenEmails = new Set();
    const seenIds = new Set();
    const validRows = [];
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || {};
      const rowNum = i + 1;
      const name = String(r.name || "").trim();
      const email = String(r.email || "")
        .trim()
        .toLowerCase();
      const role = validRoles.includes(r.role) ? r.role : "Student";
      const department = String(r.department || "").trim();
      const studentId = String(r.studentId || "")
        .trim()
        .toUpperCase();
      const hasPasswordField = r.password !== undefined && r.password !== "";
      const password = hasPasswordField ? String(r.password) : "Campus@1234";
      const courseKey = String(r.courseCode || r.course || "")
        .trim()
        .toUpperCase();
      const semester = r.semester ? Number(r.semester) : null;
      const section = String(r.section || "A")
        .trim()
        .toUpperCase();

      if (name.length < 2) {
        errors.push({ row: rowNum, email, message: "Name is too short" });
        continue;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push({ row: rowNum, email, message: "Invalid email" });
        continue;
      }
      if (existingEmails.has(email) || seenEmails.has(email)) {
        errors.push({ row: rowNum, email, message: "Duplicate email" });
        continue;
      }
      if (studentId && (existingIds.has(studentId) || seenIds.has(studentId))) {
        errors.push({ row: rowNum, email, message: `Duplicate Student ID (${studentId})` });
        continue;
      }
      if (!isStrongPassword(password)) {
        errors.push({ row: rowNum, email, message: "Password does not meet complexity policy" });
        continue;
      }
      if (role === "Admin" && adminCount >= 2) {
        errors.push({ row: rowNum, email, message: "Admin account limit (2) reached" });
        continue;
      }
      if (role === "HOD" && hodCount >= 1) {
        errors.push({ row: rowNum, email, message: "Only one HOD account is allowed" });
        continue;
      }

      const course = courseKey ? courseByKey.get(courseKey) || null : null;
      if (courseKey && !course) {
        errors.push({ row: rowNum, email, message: `Unknown course: ${r.courseCode || r.course}` });
        continue;
      }

      seenEmails.add(email);
      if (studentId) seenIds.add(studentId);
      if (role === "Admin") adminCount++;
      if (role === "HOD") hodCount++;
      validRows.push({ name, email, studentId, role, department, course, semester, section, password });
    }

    if (dryRun) {
      return res.json({
        dryRun: true,
        totalRows: rows.length,
        validCount: validRows.length,
        errorCount: errors.length,
        preview: validRows.map(({ password, ...rest }) => rest),
        errors,
      });
    }

    const created = [];
    for (const row of validRows) {
      const { password, ...fields } = row;
      const doc = await User.create({
        ...fields,
        passwordHash: await bcrypt.hash(password, 12),
        active: true,
      });
      created.push(doc._id);
    }

    await recordAudit(
      {
        actorId: req.user._id,
        action: "USERS_CSV_IMPORTED",
        resourceType: "User",
        resourceId: "bulk",
        after: { importedCount: created.length, errorCount: errors.length },
      },
      req
    );
    res.json({
      dryRun: false,
      totalRows: rows.length,
      validCount: validRows.length,
      createdCount: created.length,
      importedCount: created.length,
      errorCount: errors.length,
      errors,
    });
  } catch (e) {
    next(e);
  }
});

router.get("/registration-requests", async (_req, res, next) => {
  try {
    const items = await RegistrationRequest.find({ status: "Pending" })
      .select("-passwordHash")
      .sort({ createdAt: 1 })
      .lean();
    res.json({ items, total: items.length });
  } catch (e) {
    next(e);
  }
});

router.post("/registration-requests/:id/approve", async (req, res, next) => {
  try {
    const request = await RegistrationRequest.findOne({ _id: req.params.id, status: "Pending" }).select(
      "+passwordHash"
    );
    if (!request) return res.status(404).json({ message: "Pending registration request not found." });
    if (await User.exists({ email: request.email }))
      return res.status(409).json({ message: "An account with this email already exists." });
    const capacityError = await checkRoleCapacity(request.role);
    if (capacityError) return res.status(409).json({ message: capacityError });
    const user = await User.create({
      name: request.name,
      email: request.email,
      passwordHash: request.passwordHash,
      role: request.role,
      department: request.department,
      active: true,
    });
    request.status = "Approved";
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    request.reviewNote = String(req.body.note || "")
      .trim()
      .slice(0, 500);
    await request.save();
    await recordAudit(
      {
        actorId: req.user._id,
        action: "REGISTRATION_APPROVED",
        resourceType: "User",
        resourceId: user._id,
        after: { email: user.email, role: user.role },
      },
      req
    );
    res.status(201).json({
      message: "Request approved and account created.",
      user: await User.findById(user._id).select(safeFields).lean(),
    });
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({
        message: e.keyPattern?.role
          ? "Only one HOD account is allowed."
          : "An account with this email already exists.",
      });
    next(e);
  }
});

router.post("/registration-requests/:id/reject", async (req, res, next) => {
  try {
    const request = await RegistrationRequest.findOne({ _id: req.params.id, status: "Pending" });
    if (!request) return res.status(404).json({ message: "Pending registration request not found." });
    request.status = "Rejected";
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    request.reviewNote = String(req.body.note || "Rejected by administrator")
      .trim()
      .slice(0, 500);
    await request.save();
    await recordAudit(
      {
        actorId: req.user._id,
        action: "REGISTRATION_REJECTED",
        resourceType: "RegistrationRequest",
        resourceId: request._id,
        after: { email: request.email, role: request.role },
      },
      req
    );
    res.json({ message: "Registration request rejected." });
  } catch (e) {
    next(e);
  }
});

router.patch("/:id/status", async (req, res, next) => {
  try {
    const active = req.body.active;
    if (typeof active !== "boolean")
      return res.status(400).json({ message: "Active must be true or false." });
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found." });
    if (String(user._id) === String(req.user._id) && !active)
      return res.status(400).json({ message: "You cannot deactivate your own account." });
    if (
      user.role === "Admin" &&
      active === false &&
      (await User.countDocuments({ role: "Admin", active: true })) <= 1
    ) {
      return res.status(409).json({ message: "At least one active Admin must remain." });
    }
    user.active = active;
    if (!active) user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    await recordAudit(
      {
        actorId: req.user._id,
        action: active ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        resourceType: "User",
        resourceId: user._id,
        after: { active },
      },
      req
    );
    res.json({
      message: active ? "Account activated." : "Account deactivated.",
      user: await User.findById(user._id).select(safeFields).lean(),
    });
  } catch (e) {
    next(e);
  }
});

export default router;

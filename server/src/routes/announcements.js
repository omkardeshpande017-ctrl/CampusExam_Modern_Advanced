import { Router } from "express";
import Announcement from "../models/Announcement.js";
import User from "../models/User.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { recordAudit } from "../services/audit.service.js";
import { notifyMany } from "../services/notification.service.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const now = new Date();
    const filter =
      ["Admin", "HOD"].includes(req.user.role) && req.query.includeAll === "true"
        ? req.user.role === "HOD" && req.user.department
          ? { $or: [{ department: "" }, { department: req.user.department }] }
          : {}
        : {
            publishedAt: { $lte: now },
            audience: req.user.role,
            $and: [
              { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
              {
                $or: [
                  { department: "" },
                  ...(req.user.department
                    ? [{ department: { $regex: req.user.department, $options: "i" } }]
                    : []),
                ],
              },
            ],
          };
    const items = await Announcement.find(filter)
      .populate("createdBy", "name role")
      .sort({ priority: -1, createdAt: -1 })
      .limit(100)
      .lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.post("/", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const { title, body, priority = "Normal", expiresAt, publishNow = false } = req.body;
    const rawAudience = Array.isArray(req.body.audience)
      ? req.body.audience
      : req.body.audienceRole === "All"
        ? ["Admin", "HOD", "Teacher", "Student"]
        : req.body.audienceRole
          ? [req.body.audienceRole]
          : [];
    const audience = rawAudience.filter((r) => ["Admin", "HOD", "Teacher", "Student"].includes(r));
    if (!title?.trim() || !body?.trim() || !audience.length) {
      return res.status(400).json({ message: "Title, body and at least one audience role are required" });
    }
    const department =
      req.user.role === "HOD" ? req.user.department || "" : String(req.body.department || "").trim();
    const item = await Announcement.create({
      title: title.trim(),
      body: body.trim(),
      audience,
      department,
      priority,
      expiresAt: expiresAt || null,
      publishedAt: publishNow ? new Date() : null,
      createdBy: req.user._id,
    });
    await recordAudit(
      {
        actorId: req.user._id,
        action: "ANNOUNCEMENT_CREATED",
        resourceType: "Announcement",
        resourceId: item._id,
        after: { title: item.title, department, publishNow },
      },
      req
    );
    if (publishNow) {
      const recipFilter = { active: true, role: { $in: audience } };
      if (department) recipFilter.department = { $regex: department, $options: "i" };
      const recipients = await User.find(recipFilter).select("_id").lean();
      await notifyMany(
        recipients.map((r) => r._id),
        {
          title: `Announcement: ${item.title}`,
          message: item.body.slice(0, 300),
          type: "Announcement",
          metadata: { announcementId: item._id },
        }
      );
    }
    res.status(201).json(item);
  } catch (e) {
    next(e);
  }
});

router.patch("/:id/publish", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const existing = await Announcement.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: "Announcement not found" });
    if (
      req.user.role === "HOD" &&
      req.user.department &&
      existing.department &&
      existing.department !== req.user.department
    ) {
      return res.status(403).json({ message: "You can only publish announcements for your department." });
    }
    existing.publishedAt = new Date();
    await existing.save();

    const recipFilter = { active: true, role: { $in: existing.audience } };
    if (existing.department) recipFilter.department = { $regex: existing.department, $options: "i" };
    const recipients = await User.find(recipFilter).select("_id").lean();
    await notifyMany(
      recipients.map((r) => r._id),
      {
        title: `Announcement: ${existing.title}`,
        message: existing.body.slice(0, 300),
        type: "Announcement",
        metadata: { announcementId: existing._id },
      }
    );
    res.json(existing);
  } catch (e) {
    next(e);
  }
});

export default router;

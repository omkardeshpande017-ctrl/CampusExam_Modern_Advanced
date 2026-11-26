import { Router } from "express";
import InstitutionSettings from "../models/InstitutionSettings.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { recordAudit } from "../services/audit.service.js";

const router = Router();

function formatPublicSettings(doc) {
  const src = doc || {};
  return {
    brandName: "CampusExam",
    institutionName: src.institutionName || "Campus University",
    cellName: src.cellName || "Controller of Examinations",
    tagline: src.tagline || "One Campus. Every Exam, In Sync.",
    aboutText:
      src.aboutText ||
      "CampusExam is a digital examination and academic operations platform connecting administration, heads of department, faculty evaluators, and students.",
    supportEmail: src.supportEmail || "",
    supportPhone: src.supportPhone || "",
    officeAddress: src.officeAddress || "",
    officeHours: src.officeHours || "",
    updatedAt: src.updatedAt || null,
  };
}

router.get("/", async (_req, res, next) => {
  try {
    const doc = await InstitutionSettings.findOne({ singletonKey: "default" }).lean();
    res.json(formatPublicSettings(doc));
  } catch (e) {
    next(e);
  }
});

router.put("/", requireAuth, allowRoles("Admin"), async (req, res, next) => {
  try {
    const clean = (val, max) =>
      String(val ?? "")
        .trim()
        .slice(0, max);
    const supportEmail = clean(req.body.supportEmail, 254).toLowerCase();
    if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
      return res.status(400).json({ message: "Enter a valid support email address or leave it blank." });
    }

    const update = {
      institutionName: clean(req.body.institutionName, 140) || "Campus University",
      cellName: clean(req.body.cellName, 140) || "Controller of Examinations",
      tagline: clean(req.body.tagline, 200) || "One Campus. Every Exam, In Sync.",
      aboutText:
        clean(req.body.aboutText, 1200) ||
        "CampusExam is a digital examination and academic operations platform connecting administration, heads of department, faculty evaluators, and students.",
      supportEmail,
      supportPhone: clean(req.body.supportPhone, 60),
      officeAddress: clean(req.body.officeAddress, 240),
      officeHours: clean(req.body.officeHours, 120),
      updatedBy: req.user._id,
    };

    const doc = await InstitutionSettings.findOneAndUpdate(
      { singletonKey: "default" },
      { $set: update },
      { upsert: true, new: true, runValidators: true }
    ).lean();

    await recordAudit(
      {
        actorId: req.user._id,
        action: "INSTITUTION_SETTINGS_UPDATED",
        resourceType: "InstitutionSettings",
        resourceId: "default",
        after: { institutionName: doc.institutionName, supportEmail: doc.supportEmail },
      },
      req
    );

    res.json(formatPublicSettings(doc));
  } catch (e) {
    next(e);
  }
});

export default router;

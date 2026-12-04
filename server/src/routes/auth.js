import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import RegistrationRequest from "../models/RegistrationRequest.js";
import { isStrongPassword } from "../utils/account-policy.js";
import { requireAuth } from "../middleware/auth.js";
import { createPasswordResetToken, hashPasswordResetToken } from "../utils/password-reset.js";

const router = Router();
const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  department: u.department,
});
const genericResetMessage =
  "If an active account matches that email, password-reset instructions will be sent.";
const frontendUrl = () =>
  (process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:5173")
    .split(",")[0].trim().replace(/\/$/, "");

router.post("/register", async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");
    const role = String(req.body.role || "Student");
    const department = String(req.body.department || "").trim();
    if (name.length < 2 || name.length > 120)
      return res.status(400).json({ message: "Name must contain 2–120 characters." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return res.status(400).json({ message: "Enter a valid email address." });
    if (!["HOD", "Teacher", "Student"].includes(role))
      return res.status(400).json({
        message:
          "Public registration is available for HOD, Teacher and Student roles only. Admin accounts are created by an existing Admin.",
      });
    if (
      role === "HOD" &&
      ((await User.exists({ role: "HOD" })) ||
        (await RegistrationRequest.exists({ role: "HOD", status: "Pending" })))
    )
      return res.status(409).json({
        message: "The single HOD position is already assigned or has a pending request. Contact an Admin.",
      });
    if (!isStrongPassword(password))
      return res.status(400).json({
        message:
          "Password must be 10–128 characters and include uppercase, lowercase, a number and a symbol.",
      });
    if (await User.exists({ email }))
      return res.status(409).json({ message: "An account with this email already exists." });
    const existingRequest = await RegistrationRequest.findOne({ email, status: "Pending" });
    if (existingRequest)
      return res
        .status(409)
        .json({ message: "A registration request for this email is already awaiting Admin approval." });
    const request = await RegistrationRequest.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role,
      department,
    });
    return res.status(202).json({
      message:
        "Registration request submitted. You can sign in after an Admin approves and creates your account.",
      requestId: request._id,
    });
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "A registration request for this email is already pending." });
    next(e);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    if (typeof req.body.email !== "string" || typeof req.body.password !== "string") {
      return res.status(400).json({ message: "Email and password must be text values" });
    }
    const email = req.body.email.toLowerCase().trim();
    const password = req.body.password;
    if (!email || !password) return res.status(400).json({ message: "Email and password are required" });
    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    const secret = process.env.JWT_SECRET;
    if (!secret || secret === "development-only-change-me") {
      if (process.env.NODE_ENV === "production")
        return res
          .status(503)
          .json({ message: "Authentication is not configured securely. Contact the system administrator." });
    }
    const rememberMe = Boolean(req.body.rememberMe);
    const expiresIn = rememberMe ? "7d" : "8h";
    const token = jwt.sign(
      { sub: user._id.toString(), role: user.role, ver: user.tokenVersion || 0 },
      secret || "development-only-change-me",
      { expiresIn }
    );
    res.json({ token, expiresIn, rememberMe, user: publicUser(user) });
  } catch (e) {
    next(e);
  }
});

router.post("/forgot-password", async (req, res, next) => {
  try {
    if (typeof req.body.email !== "string") {
      return res.status(400).json({ message: "Enter a valid institution email address." });
    }
    const email = req.body.email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return res.status(400).json({ message: "Enter a valid institution email address." });
    const user = await User.findOne({ email, active: true });
    // Keep the same response for existing and unknown emails to prevent account enumeration.
    if (!user) return res.json({ message: genericResetMessage, deliveryMode: "accepted" });

    const reset = createPasswordResetToken();
    user.passwordResetTokenHash = reset.tokenHash;
    user.passwordResetExpiresAt = reset.expiresAt;
    await user.save();
    const resetUrl = `${frontendUrl()}/reset-password?token=${encodeURIComponent(reset.token)}`;

    if (process.env.SMTP_HOST && process.env.SMTP_FROM) {
      try {
        const nodemailer = await import("nodemailer");
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: String(process.env.SMTP_SECURE || "false") === "true",
          auth: process.env.SMTP_USER
            ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" }
            : undefined,
        });
        await transporter.sendMail({
          from: process.env.SMTP_FROM,
          to: user.email,
          subject: "Reset your CampusExam password",
          text: `Hello ${user.name},\n\nUse this one-time link to reset your CampusExam password. It expires in 15 minutes:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
          html: `<p>Hello ${escapeHtml(user.name)},</p><p>Use the link below to reset your CampusExam password. It expires in <strong>15 minutes</strong>.</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
        });
        return res.json({ message: genericResetMessage, deliveryMode: "smtp" });
      } catch (mailError) {
        console.error("Password reset email delivery failed:", mailError.message);
        if (process.env.NODE_ENV === "production") {
          user.passwordResetTokenHash = undefined;
          user.passwordResetExpiresAt = undefined;
          await user.save();
          return res.json({ message: genericResetMessage, deliveryMode: "disabled" });
        }
        return res.json({
          message: genericResetMessage,
          deliveryMode: "development",
          developmentResetUrl: resetUrl,
        });
      }
    }

    if (process.env.NODE_ENV === "production") {
      user.passwordResetTokenHash = undefined;
      user.passwordResetExpiresAt = undefined;
      await user.save();
      return res.json({ message: genericResetMessage, deliveryMode: "disabled" });
    }
    // Development-only helper; never expose reset tokens in production responses.
    return res.json({
      message: genericResetMessage,
      deliveryMode: "development",
      developmentResetUrl: resetUrl,
    });
  } catch (e) {
    next(e);
  }
});

router.get("/reset-password/verify", async (req, res, next) => {
  try {
    const token = String(req.query.token || "").trim();
    if (!token || token.length > 256) {
      return res.status(400).json({ valid: false, message: "This reset link is missing or invalid." });
    }
    const user = await User.findOne({
      passwordResetTokenHash: hashPasswordResetToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
      active: true,
    })
      .select("passwordResetExpiresAt")
      .lean();
    if (!user) {
      return res
        .status(400)
        .json({ valid: false, message: "This reset link is invalid or has expired. Request a new link." });
    }
    return res.json({ valid: true, expiresAt: user.passwordResetExpiresAt });
  } catch (e) {
    next(e);
  }
});

router.post("/reset-password", async (req, res, next) => {
  try {
    const token = String(req.body.token || "");
    const password = String(req.body.password || "");
    if (!token || token.length > 256)
      return res.status(400).json({ message: "This reset link is invalid. Request a new one." });
    if (password.length < 10 || password.length > 128)
      return res.status(400).json({ message: "Use a password between 10 and 128 characters." });
    if (
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/\d/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      return res
        .status(400)
        .json({ message: "Include uppercase and lowercase letters, a number and a symbol." });
    }
    const user = await User.findOne({
      passwordResetTokenHash: hashPasswordResetToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
      active: true,
    }).select("+passwordResetTokenHash +passwordResetExpiresAt +passwordHash");
    if (!user)
      return res.status(400).json({ message: "This reset link is invalid or expired. Request a new one." });
    if (await bcrypt.compare(password, user.passwordHash))
      return res.status(400).json({ message: "Choose a password different from your current password." });

    user.passwordHash = await bcrypt.hash(password, 12);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    return res.json({ message: "Password updated successfully. Please sign in with your new password." });
  } catch (e) {
    next(e);
  }
});

router.post("/change-password", requireAuth, async (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "");
    if (!currentPassword || !newPassword)
      return res.status(400).json({ message: "Current and new passwords are required." });
    if (newPassword.length < 10 || newPassword.length > 128)
      return res.status(400).json({ message: "Use a password between 10 and 128 characters." });
    if (
      !/[a-z]/.test(newPassword) ||
      !/[A-Z]/.test(newPassword) ||
      !/\d/.test(newPassword) ||
      !/[^A-Za-z0-9]/.test(newPassword)
    ) {
      return res
        .status(400)
        .json({ message: "Include uppercase and lowercase letters, a number and a symbol." });
    }
    const user = await User.findById(req.user._id).select("+passwordHash");
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash)))
      return res.status(401).json({ message: "Your current password is incorrect." });
    if (await bcrypt.compare(newPassword, user.passwordHash))
      return res.status(400).json({ message: "Choose a password different from your current password." });
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    await user.save();
    return res.json({ message: "Password changed successfully. Please sign in again." });
  } catch (e) {
    next(e);
  }
});

router.post("/logout", requireAuth, async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
    return res.json({ message: "Signed out and active tokens invalidated." });
  } catch (e) {
    next(e);
  }
});

router.get("/me", requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

function escapeHtml(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]
  );
}

export default router;

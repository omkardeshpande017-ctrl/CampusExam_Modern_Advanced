import { Router } from "express";
import Notification from "../models/Notification.js";
import { requireAuth } from "../middleware/auth.js";
const router = Router();
router.use(requireAuth);
router.get("/", async (req, res, next) => {
  try {
    const filter = { recipient: req.user._id };
    if (req.query.unread === "true") filter.readAt = null;
    const items = await Notification.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});
router.patch("/:id/read", async (req, res, next) => {
  try {
    const item = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id },
      { $set: { readAt: new Date() } },
      { new: true }
    );
    if (!item) return res.status(404).json({ message: "Notification not found" });
    res.json(item);
  } catch (e) {
    next(e);
  }
});
export default router;

import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, maxlength: 180 },
    message: { type: String, required: true, maxlength: 2000 },
    type: { type: String, default: "General" },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);
schema.index({ recipient: 1, readAt: 1, createdAt: -1 });
export default mongoose.model("Notification", schema);

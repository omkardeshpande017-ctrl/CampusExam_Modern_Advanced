import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    body: { type: String, required: true, maxlength: 20000 },
    audience: [{ type: String, enum: ["Admin", "HOD", "Teacher", "Student"] }],
    department: { type: String, default: "", trim: true },
    priority: { type: String, enum: ["Low", "Normal", "High", "Urgent"], default: "Normal" },
    publishedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.model("Announcement", schema);

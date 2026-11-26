import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    studentId: { type: String, default: "", trim: true, uppercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["Admin", "HOD", "Teacher", "Student"], required: true },
    department: { type: String, default: "" },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", default: null },
    semester: { type: Number, min: 1, max: 16, default: null },
    section: { type: String, default: "A", trim: true, uppercase: true },
    academicYear: { type: String, default: "2026-27", trim: true },
    active: { type: Boolean, default: true },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

schema.index({ passwordResetTokenHash: 1 }, { sparse: true });
schema.index(
  { studentId: 1 },
  { unique: true, partialFilterExpression: { studentId: { $type: "string", $gt: "" } } }
);
// Database-level guard: only one HOD user document may exist, even under concurrent approvals.
schema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: "HOD" } });

export default mongoose.model("User", schema);

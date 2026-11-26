import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["HOD", "Teacher", "Student"], required: true },
    department: { type: String, trim: true, default: "", maxlength: 120 },
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending", index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, default: "", maxlength: 500 },
  },
  { timestamps: true }
);

schema.index({ email: 1, status: 1 });
schema.index({ email: 1 }, { unique: true, partialFilterExpression: { status: "Pending" } });
export default mongoose.model("RegistrationRequest", schema);

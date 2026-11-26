import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true, index: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    startedAt: { type: Date, default: Date.now },
    deadlineAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    autoSubmitted: { type: Boolean, default: false },
    status: { type: String, enum: ["In Progress", "Submitted", "Evaluated", "Void"], default: "In Progress" },
    attemptNumber: { type: Number, min: 1, default: 1 },
    submissionReceipt: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

schema.index({ exam: 1, student: 1, attemptNumber: 1 }, { unique: true });
schema.index({ status: 1, updatedAt: -1 });
schema.index({ student: 1, updatedAt: -1 });

export default mongoose.model("ExamAttempt", schema);

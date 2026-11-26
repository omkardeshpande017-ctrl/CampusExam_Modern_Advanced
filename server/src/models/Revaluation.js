import mongoose from "mongoose";

const windowSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam" },
    subjects: [String],
    opensAt: { type: Date, required: true },
    deadline: { type: Date, required: true },
    fee: { type: Number, min: 0, default: 0 },
    status: { type: String, enum: ["Draft", "Open", "Paused", "Closed"], default: "Draft" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

const applicationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true },
    subject: { type: String, required: true },
    reason: { type: String, maxlength: 1000, default: "" },
    originalMarks: { type: Number, default: null },
    maxMarks: { type: Number, default: null },
    recommendedMarks: { type: Number, default: null },
    revisedMarks: { type: Number, default: null },
    reviewerNote: { type: String, maxlength: 1000, default: "" },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected", "In Review", "Completed"],
      default: "Pending",
    },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decisionReason: String,
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: Date,
    history: [
      {
        action: String,
        actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        note: String,
        marksSnapshot: Number,
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

applicationSchema.index({ student: 1, exam: 1, subject: 1 }, { unique: true });

export const RevaluationWindow = mongoose.model("RevaluationWindow", windowSchema);
export const RevaluationApplication = mongoose.model("RevaluationApplication", applicationSchema);

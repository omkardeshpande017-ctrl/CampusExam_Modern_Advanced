import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    semester: { type: Number, required: true },
    section: { type: String, default: "A" },
    examTitle: { type: String, required: true, trim: true },
    examType: {
      type: String,
      enum: ["Internal Assessment", "Mid-Semester", "End-Semester", "Practical", "Supplementary", "Quiz"],
      default: "Internal Assessment",
    },
    durationMinutes: { type: Number, min: 1, max: 600, required: true },
    maxMarks: { type: Number, min: 1, required: true },
    instructions: { type: String, default: "" },
    paperText: { type: String, default: "" },
    attachmentUrl: { type: String, default: "" },
    status: {
      type: String,
      enum: ["Draft", "Submitted", "Under Review", "Approved", "Changes Requested", "Rejected"],
      default: "Submitted",
    },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewNote: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);
schema.index({ subject: 1, semester: 1, status: 1 });
export default mongoose.model("ExamPaperSubmission", schema);

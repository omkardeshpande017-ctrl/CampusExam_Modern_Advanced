import mongoose from "mongoose";

const questionWiseResultSchema = new mongoose.Schema(
  {
    questionLabel: { type: String, required: true },
    section: { type: String, default: "General" },
    maxMarks: { type: Number, required: true, min: 0 },
    awardedMarks: { type: Number, required: true, min: 0 },
    status: { type: String, default: "evaluated" },
    note: { type: String, default: "" },
  },
  { _id: false }
);

const publicationEventSchema = new mongoose.Schema(
  {
    action: { type: String, enum: ["created", "approved", "published", "revised"], required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const schema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true },
    attempt: { type: mongoose.Schema.Types.ObjectId, ref: "ExamAttempt", default: null },
    evaluation: { type: mongoose.Schema.Types.ObjectId, ref: "Evaluation", default: null },
    subject: { type: String, required: true },
    marksObtained: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, required: true, min: 1 },
    percentage: { type: Number, min: 0, max: 100, default: 0 },
    grade: { type: String, default: "" },
    resultStatus: { type: String, enum: ["Pass", "Fail", "Pending"], default: "Pending" },
    status: { type: String, enum: ["Draft", "Approved", "Published", "Revised"], default: "Draft" },
    version: { type: Number, default: 1 },
    previousVersion: { type: mongoose.Schema.Types.ObjectId, ref: "Result" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    publishedAt: { type: Date, default: null },
    teacherFeedback: { type: String, default: "" },
    structuredFeedback: {
      strengths: { type: String, default: "" },
      improvements: { type: String, default: "" },
      suggestions: { type: String, default: "" },
      overallRemarks: { type: String, default: "" },
    },
    questionWiseMarks: { type: [questionWiseResultSchema], default: [] },
    showQuestionWiseMarks: { type: Boolean, default: true },
    publicationHistory: { type: [publicationEventSchema], default: [] },
  },
  { timestamps: true }
);

schema.index({ student: 1, exam: 1, version: 1 });
schema.index({ exam: 1, status: 1 });
schema.index({ student: 1, status: 1, updatedAt: -1 });

export default mongoose.model("Result", schema);

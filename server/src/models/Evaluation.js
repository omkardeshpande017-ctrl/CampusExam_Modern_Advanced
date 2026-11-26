import mongoose from "mongoose";

const questionMarkSchema = new mongoose.Schema(
  {
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question", default: null },
    questionKey: { type: String, required: true, trim: true, maxlength: 80 },
    questionLabel: { type: String, required: true, trim: true, maxlength: 120 },
    section: { type: String, default: "General", trim: true, maxlength: 120 },
    maxMarks: { type: Number, required: true, min: 0 },
    awardedMarks: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "evaluated", "unanswered", "recheck"],
      default: "pending",
    },
    markedForRecheck: { type: Boolean, default: false },
    note: { type: String, default: "", trim: true, maxlength: 1500 },
  },
  { _id: false }
);

const annotationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 80 },
    pageNumber: { type: Number, required: true, min: 1, max: 40 },
    type: {
      type: String,
      enum: ["pen", "highlighter", "text", "check", "cross", "underline", "rect", "circle", "comment"],
      required: true,
    },
    color: { type: String, default: "#dc2626", maxlength: 32 },
    width: { type: Number, min: 0.5, max: 60, default: 2.5 },
    alpha: { type: Number, min: 0.05, max: 1, default: 1 },
    x: { type: Number, default: 0 },
    y: { type: Number, default: 0 },
    w: { type: Number, default: 0 },
    h: { type: Number, default: 0 },
    text: { type: String, default: "", trim: true, maxlength: 500 },
    points: { type: [[Number]], default: [] },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const sectionMarkSchema = new mongoose.Schema(
  {
    section: { type: String, required: true, trim: true, maxlength: 120 },
    awardedMarks: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const revisionHistorySchema = new mongoose.Schema(
  {
    revision: { type: Number, required: true },
    evaluator: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: ["draft_saved", "finalized", "re_evaluated"], required: true },
    totalAwarded: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, required: true, min: 1 },
    reason: { type: String, default: "", trim: true, maxlength: 500 },
    changedQuestions: { type: [String], default: [] },
    annotationCount: { type: Number, default: 0 },
    feedbackSummary: { type: String, default: "", maxlength: 300 },
    savedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const schema = new mongoose.Schema(
  {
    attempt: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ExamAttempt",
      required: true,
      unique: true,
      index: true,
    },
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true, index: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    evaluator: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    questionMarks: { type: [questionMarkSchema], default: [] },
    sectionMarks: { type: [sectionMarkSchema], default: [] },
    annotations: { type: [annotationSchema], default: [] },
    totalAwarded: { type: Number, required: true, min: 0, default: 0 },
    maxMarks: { type: Number, required: true, min: 1, default: 100 },
    percentage: { type: Number, min: 0, max: 100, default: 0 },
    grade: { type: String, default: "" },
    resultStatus: { type: String, enum: ["Pass", "Fail", "Pending"], default: "Pending" },
    generalNotes: { type: String, default: "", trim: true, maxlength: 4000 },
    structuredFeedback: {
      strengths: { type: String, default: "", trim: true, maxlength: 2000 },
      improvements: { type: String, default: "", trim: true, maxlength: 2000 },
      suggestions: { type: String, default: "", trim: true, maxlength: 2000 },
      overallRemarks: { type: String, default: "", trim: true, maxlength: 2000 },
    },
    status: { type: String, enum: ["In Progress", "Completed"], default: "In Progress" },
    locked: { type: Boolean, default: false },
    revision: { type: Number, min: 0, default: 0 },
    evaluationDeadline: { type: Date, default: null },
    evaluatedAt: { type: Date, default: null },
    revisionHistory: { type: [revisionHistorySchema], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true }
);

schema.index({ exam: 1, status: 1 });

export default mongoose.model("Evaluation", schema);

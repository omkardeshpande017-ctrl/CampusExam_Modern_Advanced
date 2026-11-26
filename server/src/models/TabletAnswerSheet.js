import mongoose from "mongoose";

const strokeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 80 },
    tool: { type: String, enum: ["pen", "pencil", "highlighter", "eraser"], default: "pen" },
    color: { type: String, default: "#1e3a8a", maxlength: 32 },
    width: { type: Number, min: 0.5, max: 80, default: 2.8 },
    alpha: { type: Number, min: 0.05, max: 1, default: 1 },
    // Compact array of [x, y, pressure]
    points: { type: [[Number]], default: [] },
  },
  { _id: false }
);

const pageSchema = new mongoose.Schema(
  {
    pageId: { type: String, required: true, trim: true, maxlength: 80 },
    pageNumber: { type: Number, required: true, min: 1, max: 40 },
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question", default: null },
    questionLabel: { type: String, default: "", trim: true, maxlength: 60 },
    strokes: { type: [strokeSchema], default: [] },
    strokeCount: { type: Number, min: 0, default: 0 },
    dimensions: {
      width: { type: Number, default: 900 },
      height: { type: Number, default: 1240 },
    },
    canvasMeta: { type: mongoose.Schema.Types.Mixed, default: {} },
    hasInk: { type: Boolean, default: false },
    contentHash: { type: String, default: "", maxlength: 128 },
    revision: { type: Number, min: 1, default: 1 },
    idempotencyKey: { type: String, default: "", maxlength: 128 },
    snapshotPath: { type: String, default: "", maxlength: 512 },
    snapshotMime: { type: String, default: "", maxlength: 64 },
    storageMode: {
      type: String,
      enum: ["vector_strokes", "object_storage", "inline_snapshot"],
      default: "vector_strokes",
    },
    lastModifiedAt: { type: Date, default: Date.now },
    lastSavedAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const questionStateSchema = new mongoose.Schema(
  {
    questionKey: { type: String, required: true, trim: true, maxlength: 80 },
    questionNumber: { type: Number, min: 1, default: 1 },
    questionLabel: { type: String, default: "", trim: true, maxlength: 60 },
    status: {
      type: String,
      enum: ["not_visited", "visited", "partially_answered", "answered", "review", "unanswered"],
      default: "not_visited",
    },
    visited: { type: Boolean, default: false },
    markedForReview: { type: Boolean, default: false },
    strokeCount: { type: Number, min: 0, default: 0 },
    linkedPages: { type: [Number], default: [] },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const revisionEntrySchema = new mongoose.Schema(
  {
    sheetRevision: { type: Number, required: true },
    pageId: { type: String, default: "" },
    pageNumber: { type: Number, default: 0 },
    pageRevision: { type: Number, default: 0 },
    questionLabel: { type: String, default: "" },
    strokeCount: { type: Number, default: 0 },
    action: { type: String, enum: ["save", "delete", "sync", "meta", "submit"], default: "save" },
    idempotencyKey: { type: String, default: "" },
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
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", default: null, index: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    revision: { type: Number, min: 0, default: 0 },
    pages: { type: [pageSchema], default: [] },
    questionStates: { type: [questionStateSchema], default: [] },
    revisionHistory: { type: [revisionEntrySchema], default: [] },
    processedKeys: { type: [String], default: [] },
    submissionIdempotencyKey: { type: String, default: "", maxlength: 128 },
    lastSavedAt: { type: Date, default: Date.now },
    lastSyncedAt: { type: Date, default: Date.now },
    submittedAt: { type: Date, default: null },
    autoSubmitted: { type: Boolean, default: false },
  },
  { timestamps: true, optimisticConcurrency: true }
);

export default mongoose.model("TabletAnswerSheet", schema);

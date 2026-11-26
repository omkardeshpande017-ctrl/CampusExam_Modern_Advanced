import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    attempt: { type: mongoose.Schema.Types.ObjectId, ref: "ExamAttempt", required: true, index: true },
    question: { type: mongoose.Schema.Types.ObjectId, ref: "Question", required: true },
    response: { type: mongoose.Schema.Types.Mixed, default: null },
    savedAt: { type: Date, default: Date.now },
    autosaveVersion: { type: Number, min: 1, default: 1 },
  },
  { timestamps: true }
);
schema.index({ attempt: 1, question: 1 }, { unique: true });
export default mongoose.model("Answer", schema);

import mongoose from "mongoose";
const schema = new mongoose.Schema({
  exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true, index: true },
  subject: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  type: { type: String, enum: ["MCQ", "MULTI_SELECT", "SHORT_ANSWER", "DESCRIPTIVE"], required: true },
  prompt: { type: String, required: true, trim: true, maxlength: 10000 },
  options: [{ label: String, text: String }],
  answerKey: { type: mongoose.Schema.Types.Mixed, select: false },
  marks: { type: Number, required: true, min: 0.5 },
  negativeMarks: { type: Number, min: 0, default: 0 },
  difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], default: "MEDIUM" },
  rubric: [{ criterion: String, description: String, marks: Number }],
  position: { type: Number, default: 0 }
}, { timestamps: true });
schema.index({ exam: 1, position: 1 });
export default mongoose.model("Question", schema);

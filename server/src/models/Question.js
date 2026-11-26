import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", default: null, index: true },
    subjectRef: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", default: null, index: true },
    subject: { type: String, required: true, trim: true },
    semester: { type: Number, min: 1, max: 16, default: null },
    examType: {
      type: String,
      enum: ["Internal Assessment", "Mid-Semester", "End-Semester", "Practical", "Supplementary", "Quiz", ""],
      default: "",
    },
    unit: { type: String, default: "", trim: true, maxlength: 80 },
    topic: { type: String, default: "", trim: true, maxlength: 140 },
    instructions: { type: String, default: "", trim: true, maxlength: 1000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: ["MCQ", "MULTI_SELECT", "SHORT_ANSWER", "DESCRIPTIVE", "PROGRAMMING", "MATHEMATICAL"],
      required: true,
    },
    prompt: { type: String, required: true, trim: true, maxlength: 10000 },
    options: [{ label: String, text: String }],
    answerKey: { type: mongoose.Schema.Types.Mixed, select: false },
    marks: { type: Number, required: true, min: 0.5 },
    negativeMarks: { type: Number, min: 0, default: 0 },
    difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], default: "MEDIUM" },
    rubric: [{ criterion: String, description: String, marks: Number }],
    position: { type: Number, default: 0 },
    version: { type: Number, default: 1 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schema.index({ exam: 1, position: 1 });
schema.index({ subject: 1, semester: 1, difficulty: 1 });

export default mongoose.model("Question", schema);

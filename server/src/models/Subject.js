import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    semester: { type: Number, min: 1, max: 16, required: true },
    credits: { type: Number, min: 0, default: 0 },
    maxMarks: { type: Number, min: 1, default: 100 },
    passMarks: { type: Number, min: 0, default: 35 },
    examTypes: {
      type: [String],
      default: ["Internal Assessment", "Mid-Semester", "End-Semester"],
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schema.index({ code: 1, course: 1 }, { unique: true });

export default mongoose.model("Subject", schema);

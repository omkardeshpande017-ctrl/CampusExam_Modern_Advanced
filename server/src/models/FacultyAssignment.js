import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true, index: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    semester: { type: Number, min: 1, max: 16, required: true },
    section: { type: String, trim: true, default: "A" },
    academicYear: { type: String, required: true, trim: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
schema.index(
  { teacher: 1, subject: 1, course: 1, semester: 1, section: 1, academicYear: 1 },
  { unique: true }
);
export default mongoose.model("FacultyAssignment", schema);

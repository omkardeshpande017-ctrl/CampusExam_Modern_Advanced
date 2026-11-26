import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    subjectCode: { type: String, default: "", trim: true, uppercase: true },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, min: 1, max: 600, default: 60 },
    maxMarks: { type: Number, min: 1, default: null },
    status: {
      type: String,
      enum: ["Draft", "Scheduled", "Active", "Submitted", "Completed", "Published"],
      default: "Scheduled",
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    department: { type: String, default: "" },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", default: null },
    semester: { type: Number, min: 1, max: 16, default: null },
    section: { type: String, default: "A" },
    instructions: { type: String, default: "" },
    questionPaperUrl: { type: String, default: "" },
    questionPaperText: { type: String, default: "" },
    assignedTeacher: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    assignedStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    paperSubmission: { type: mongoose.Schema.Types.ObjectId, ref: "ExamPaperSubmission", default: null },
  },
  { timestamps: true }
);

schema.index({ scheduledAt: 1, status: 1 });
schema.index({ department: 1, status: 1, scheduledAt: -1 });
schema.index({ course: 1, semester: 1, section: 1, scheduledAt: 1 });

export default mongoose.model("Exam", schema);

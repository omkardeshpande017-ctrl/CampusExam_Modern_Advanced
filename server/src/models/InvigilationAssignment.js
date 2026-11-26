import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    exam: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true, index: true },
    invigilator: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    hall: { type: mongoose.Schema.Types.ObjectId, ref: "ExamHall", required: true, index: true },
    startsAt: { type: Date, required: true, index: true },
    endsAt: { type: Date, required: true, index: true },
    candidateCount: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ["Assigned", "Confirmed", "Released"], default: "Assigned" },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);
schema.index({ exam: 1, invigilator: 1 }, { unique: true });
schema.index({ hall: 1, startsAt: 1, endsAt: 1, status: 1 });
schema.index({ invigilator: 1, startsAt: 1, endsAt: 1, status: 1 });
export default mongoose.model("InvigilationAssignment", schema);

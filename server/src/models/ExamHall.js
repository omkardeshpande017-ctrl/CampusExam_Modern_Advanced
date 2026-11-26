import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true, uppercase: true, unique: true },
    name: { type: String, required: true, trim: true },
    building: { type: String, required: true, trim: true },
    floor: { type: String, default: "" },
    capacity: { type: Number, required: true, min: 1, max: 5000 },
    facilities: [{ type: String, trim: true }],
    accessibilityNotes: { type: String, default: "" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
schema.index({ active: 1, capacity: 1 });
export default mongoose.model("ExamHall", schema);

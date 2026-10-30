import mongoose from "mongoose";
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, uppercase: true, unique: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
  durationSemesters: { type: Number, min: 1, max: 16, required: true },
  active: { type: Boolean, default: true }
}, { timestamps: true });
export default mongoose.model("Course", schema);

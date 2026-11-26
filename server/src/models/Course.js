import mongoose from "mongoose";

const semesterConfigSchema = new mongoose.Schema(
  {
    semester: { type: Number, min: 1, max: 16, required: true },
    academicYear: { type: String, default: "2026-27", trim: true },
    active: { type: Boolean, default: true },
  },
  { _id: false }
);

const sectionConfigSchema = new mongoose.Schema(
  {
    semester: { type: Number, min: 1, max: 16, default: 1 },
    name: { type: String, required: true, trim: true, uppercase: true, maxlength: 16 },
    capacity: { type: Number, min: 1, max: 500, default: 60 },
    active: { type: Boolean, default: true },
  },
  { _id: false }
);

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, unique: true },
    degreeType: { type: String, default: "B.E.", trim: true, maxlength: 40 },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
    durationSemesters: { type: Number, min: 1, max: 16, required: true },
    semesterConfigs: { type: [semesterConfigSchema], default: [] },
    sectionConfigs: { type: [sectionConfigSchema], default: [] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model("Course", schema);

import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    singletonKey: { type: String, default: "default", unique: true },
    institutionName: { type: String, default: "Campus University", trim: true, maxlength: 140 },
    cellName: { type: String, default: "Controller of Examinations", trim: true, maxlength: 140 },
    tagline: { type: String, default: "One Campus. Every Exam, In Sync.", trim: true, maxlength: 200 },
    aboutText: {
      type: String,
      default:
        "CampusExam is a digital examination and academic operations platform connecting administration, heads of department, faculty evaluators, and students.",
      trim: true,
      maxlength: 1200,
    },
    supportEmail: { type: String, default: "", trim: true, lowercase: true, maxlength: 254 },
    supportPhone: { type: String, default: "", trim: true, maxlength: 60 },
    officeAddress: { type: String, default: "", trim: true, maxlength: 240 },
    officeHours: { type: String, default: "", trim: true, maxlength: 120 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export default mongoose.model("InstitutionSettings", schema);


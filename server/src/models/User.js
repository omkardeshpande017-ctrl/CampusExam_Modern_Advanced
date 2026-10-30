import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['Admin', 'HOD', 'Teacher', 'Student'], required: true },
  department: { type: String, default: '' },
  active: { type: Boolean, default: true },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpiresAt: { type: Date, select: false },
  tokenVersion: { type: Number, default: 0 }
}, { timestamps: true });

schema.index({ passwordResetTokenHash: 1 }, { sparse: true });
// Database-level guard: only one HOD user document may exist, even under concurrent approvals.
schema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: 'HOD' } });
export default mongoose.model('User', schema);

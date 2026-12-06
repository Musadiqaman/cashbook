import mongoose from 'mongoose';
const { Schema } = mongoose;
const userSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    currency: { type: String, enum: ['PKR', 'USD', 'AED', 'GBP', 'EUR', 'INR'], default: 'PKR' },
    timezone: { type: String, default: 'Asia/Karachi' },
    workspaceId: { type: String },
    role: { type: String, enum: ['super_admin', 'admin', 'cashier'] },
    isActive: { type: Boolean, default: true },
    authVersion: { type: Number, default: 0 },
  },
  { timestamps: true, autoIndex: false },
);
userSchema.index({ email: 1 }, { unique: true, name: 'user_email_unique' });
userSchema.index(
  { role: 1 },
  { unique: true, partialFilterExpression: { role: 'super_admin' }, name: 'one_super_admin' },
);
userSchema.index({ workspaceId: 1, role: 1, createdAt: 1 }, { name: 'workspace_members' });
export default mongoose.model('User', userSchema);

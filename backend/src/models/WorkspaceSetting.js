import mongoose from 'mongoose';
const { Schema } = mongoose;
const workspaceSettingSchema = new Schema({
  workspaceId: { type: String, required: true, unique: true },
  entryLockEnabled: { type: Boolean, default: false },
  entryLockStart: { type: String, default: '20:00' },
  entryLockEnd: { type: String, default: '08:00' },
  timezone: { type: String, default: 'Asia/Karachi' },
}, { timestamps: true, autoIndex: false });
export default mongoose.model('WorkspaceSetting', workspaceSettingSchema);

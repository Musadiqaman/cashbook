import mongoose from 'mongoose';
const { Schema } = mongoose;
const activitySchema = new Schema(
  {
    workspaceId: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, required: true },
    actorName: { type: String, required: true },
    targetUserId: { type: Schema.Types.ObjectId },
    targetUserName: String,
    entryId: { type: Schema.Types.ObjectId },
    action: {
      type: String,
      enum: ['entry_created', 'entry_updated', 'entry_deleted', 'entry_trashed', 'entry_restored', 'entry_permanently_deleted', 'admin_created', 'admin_linked', 'cashier_created', 'cashier_linked', 'brother_created', 'account_updated', 'account_archived', 'account_permanently_deleted', 'user_updated', 'user_password_reset', 'user_enabled', 'user_disabled', 'user_deleted'],
      required: true,
    },
    details: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false, autoIndex: false },
);
activitySchema.index({ workspaceId: 1, createdAt: -1, _id: -1 }, { name: 'activity_workspace_date' });
activitySchema.index({ workspaceId: 1, actorId: 1, createdAt: -1 }, { name: 'activity_actor_date' });
export default mongoose.model('ActivityLog', activitySchema);

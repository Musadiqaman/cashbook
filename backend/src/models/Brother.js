import mongoose from 'mongoose';
const { Schema } = mongoose;
const brotherSchema = new Schema(
  {
    workspaceId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    normalizedName: { type: String, required: true, maxlength: 80 },
    // Used only by the one-time migration from the previous account-as-member model.
    legacyUserId: { type: Schema.Types.ObjectId },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    active: { type: Boolean, default: true },
    // A deleted account is retained as a hidden historical reference so its entries remain intact.
    deleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
  },
  { timestamps: true, autoIndex: false },
);
brotherSchema.index({ workspaceId: 1, normalizedName: 1 }, { unique: true, name: 'brother_workspace_name_unique' });
brotherSchema.index(
  { workspaceId: 1, legacyUserId: 1 },
  { unique: true, partialFilterExpression: { legacyUserId: { $exists: true } }, name: 'brother_legacy_user_unique' },
);
brotherSchema.index({ workspaceId: 1, active: 1, createdAt: 1 }, { name: 'brother_workspace_active' });
export default mongoose.model('Brother', brotherSchema);

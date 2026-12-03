import { WorkspaceSetting, User } from '../models/index.js';
export async function getWorkspaceSettings(actor) {
  const [current, owner] = await Promise.all([
    WorkspaceSetting.findOne({ workspaceId: actor.workspaceId }).lean(),
    User.findOne({ workspaceId: actor.workspaceId, role: 'super_admin' }).select('timezone').lean(),
  ]);
  return {
    entryLockEnabled: current?.entryLockEnabled ?? false,
    entryLockStart: current?.entryLockStart || '20:00',
    entryLockEnd: current?.entryLockEnd || '08:00',
    timezone: current?.timezone || owner?.timezone || actor.timezone || 'Asia/Karachi',
  };
}
export async function updateWorkspaceSettings(actor, input) {
  const owner = await User.findOne({ workspaceId: actor.workspaceId, role: 'super_admin' }).select('timezone').lean();
  const updated = await WorkspaceSetting.findOneAndUpdate(
    { workspaceId: actor.workspaceId },
    { $set: { ...input, timezone: owner?.timezone || actor.timezone || 'Asia/Karachi' } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  return {
    entryLockEnabled: updated.entryLockEnabled,
    entryLockStart: updated.entryLockStart,
    entryLockEnd: updated.entryLockEnd,
    timezone: updated.timezone,
  };
}

import { Brother, Entry, ActivityLog } from '../models/index.js';
import { AppError } from '../utils/errors.js';

const normalize = (name) => name.trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('en');

export async function listBrothers(workspaceId, includeDeleted = false) {
  const members = await Brother.find({
    workspaceId,
    ...(includeDeleted ? {} : { deleted: { $ne: true } }),
  })
    .select('_id name active deleted createdAt')
    .sort({ name: 1, _id: 1 })
    .lean();
  return members.map((member) => ({
    id: String(member._id),
    name: member.name,
    active: member.active !== false,
    deleted: member.deleted === true,
    createdAt: member.createdAt,
  }));
}

export async function createBrother(actor, input) {
  const name = input.name.trim().replace(/\s+/g, ' ');
  const normalizedName = normalize(name);
  try {
    const brother = await Brother.create({
      workspaceId: actor.workspaceId,
      name,
      normalizedName,
      createdBy: actor._id,
      active: true,
      deleted: false,
    });
    await ActivityLog.create({
      workspaceId: actor.workspaceId,
      actorId: actor._id,
      actorName: actor.name,
      targetUserName: brother.name,
      action: 'brother_created',
      details: { memberId: String(brother._id), memberName: brother.name },
    });
    return { id: String(brother._id), name: brother.name, createdAt: brother.createdAt };
  } catch (error) {
    if (error.code === 11000)
      throw new AppError(409, 'BROTHER_ALREADY_EXISTS', 'An account with this name already exists in the cashbook.');
    throw error;
  }
}


export async function updateBrother(actor, id, input) {
  if (!/^[a-f\d]{24}$/i.test(String(id)))
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This account was not found.');
  const brother = await Brother.findOne({ _id: id, workspaceId: actor.workspaceId, active: true });
  if (!brother) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This account was not found or is archived.');
  const name = input.name.trim().replace(/\s+/g, ' ');
  const normalizedName = normalize(name);
  try {
    brother.name = name;
    brother.normalizedName = normalizedName;
    await brother.save();
  } catch (error) {
    if (error.code === 11000)
      throw new AppError(409, 'ACCOUNT_ALREADY_EXISTS', 'An account with this name already exists in the cashbook.');
    throw error;
  }
  await ActivityLog.create({
    workspaceId: actor.workspaceId,
    actorId: actor._id,
    actorName: actor.name,
    targetUserName: brother.name,
    action: 'account_updated',
    details: { memberId: String(brother._id), memberName: brother.name },
  });
  return { id: String(brother._id), name: brother.name, active: brother.active, updatedAt: brother.updatedAt };
}

export async function deleteBrother(actor, id) {
  if (!/^[a-f\d]{24}$/i.test(String(id)))
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This account was not found.');
  const brother = await Brother.findOne({
    _id: id,
    workspaceId: actor.workspaceId,
    deleted: { $ne: true },
  });
  if (!brother) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This account was not found.');

  const memberKeyClauses = [{ memberId: brother._id }];
  if (brother.legacyUserId) {
    memberKeyClauses.push({ memberId: brother.legacyUserId });
    memberKeyClauses.push({ memberId: { $exists: false }, userId: brother.legacyUserId });
  }
  const linkedFilter = { $or: memberKeyClauses };
  const preservedEntries = await Entry.countDocuments(linkedFilter);

  // Hide the ledger account from active account lists, but keep this historical
  // reference so old entries, receipts, reports and image attachments still work.
  await Brother.updateOne(
    { _id: brother._id, workspaceId: actor.workspaceId, deleted: { $ne: true } },
    {
      $set: {
        active: false,
        deleted: true,
        deletedAt: new Date(),
        normalizedName: `deleted-${brother._id}`,
      },
    },
  );

  await ActivityLog.create({
    workspaceId: actor.workspaceId,
    actorId: actor._id,
    actorName: actor.name,
    targetUserName: brother.name,
    action: 'account_permanently_deleted',
    details: {
      memberId: String(brother._id),
      memberName: brother.name,
      preservedEntries,
    },
  });
  return { id: String(id), deleted: true, preservedEntries };
}

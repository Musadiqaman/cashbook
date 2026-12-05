import { Brother, ActivityLog } from '../models/index.js';
import { AppError } from '../utils/errors.js';

const normalize = (name) => name.trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('en');

export async function listBrothers(workspaceId) {
  const members = await Brother.find({ workspaceId, active: true })
    .select('_id name createdAt')
    .sort({ name: 1, _id: 1 })
    .lean();
  return members.map((member) => ({ id: String(member._id), name: member.name, createdAt: member.createdAt }));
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

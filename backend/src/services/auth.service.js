import mongoose from 'mongoose';
import { User, Session, ActivityLog, WorkspaceSetting } from '../models/index.js';
import { hashPassword, verifyPassword, newToken, sha256 } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../config/logger.js';

export function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    currency: user.currency,
    timezone: user.timezone,
    createdAt: user.createdAt,
    role: user.role || 'admin',
    isActive: user.isActive !== false,
    workspaceId: user.workspaceId || 'family',
  };
}
export async function makeSession(user) {
  const token = newToken(),
    expiresAt = new Date(Date.now() + 365 * 86400000);
  await Session.create({
    userId: user._id,
    tokenHash: sha256(token),
    authVersion: user.authVersion,
    expiresAt,
  });
  return { token, expiresAt };
}
async function discardPending(token) {
  await Session.deleteOne({ tokenHash: sha256(token) }).catch(() => {
    logger.warn('Unissued session cleanup deferred to expiry');
  });
}
export async function registrationStatus() {
  return { registrationOpen: !(await User.exists({})) };
}

export async function register(data) {
  // Public registration is only for the initial Super Admin. Further accounts
  // must be created or linked by that Super Admin from the team settings.
  if (await User.countDocuments({}))
    throw new AppError(
      403,
      'REGISTRATION_CLOSED',
      'Public registration is closed. Ask your Super Admin to create your account.',
    );
  const passwordHash = await hashPassword(data.password);
  const _id = new mongoose.Types.ObjectId();
  const session = await makeSession({ _id, authVersion: 0 });
  try {
    const user = await User.create({
      _id,
      name: data.name,
      email: data.email,
      passwordHash,
      currency: data.currency,
      timezone: data.timezone,
      workspaceId: 'family',
      role: 'super_admin',
    });
    return { user: publicUser(user), ...session };
  } catch (error) {
    await discardPending(session.token);
    if (error.code === 11000)
      throw new AppError(409, 'REGISTRATION_FAILED', 'An account already exists. Please sign in.');
    throw error;
  }
}
export async function login(data) {
  let user = await User.findOne({ email: data.email }).select('+passwordHash');
  const valid = await verifyPassword(data.password, user?.passwordHash);
  if (!user || !valid)
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  if (user.isActive === false)
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This login account has been disabled. Contact your administrator.');

  // Safe one-time migration: the first legacy account to sign in becomes the
  // Super Admin. Other legacy accounts can then be linked by that admin.
  const userId = user._id;
  if (!user.workspaceId) {
    const superAdmin = await User.findOne({ role: 'super_admin' }).lean();
    if (!superAdmin) {
      try {
        user = await User.findOneAndUpdate(
          { _id: user._id, $or: [{ workspaceId: { $exists: false } }, { workspaceId: null }] },
          { $set: { workspaceId: 'family', role: 'super_admin' } },
          { returnDocument: 'after', runValidators: true },
        ).select('+passwordHash');
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    if (!user?.workspaceId) user = await User.findById(userId).select('+passwordHash');
  }
  if (!user?.workspaceId)
    throw new AppError(
      403,
      'NOT_IN_WORKSPACE',
      'This account is not linked to the family cashbook. Ask the Super Admin to add it.',
    );
  if (!user.role)
    user = await User.findByIdAndUpdate(user._id, { $set: { role: 'admin' } }, { new: true }).select('+passwordHash');
  return { user: publicUser(user), ...(await makeSession(user)) };
}

export async function listMembers(workspaceId) {
  const users = await User.find({ workspaceId })
    .select('name email role currency createdAt isActive')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  return users.map((member) => ({
    id: String(member._id),
    name: member.name,
    email: member.email,
    role: member.role || 'admin',
    isActive: member.isActive !== false,
    currency: member.currency,
    createdAt: member.createdAt,
  }));
}

export async function createAdmin(actor, data) {
  const existing = await User.findOne({ email: data.email }).select('+passwordHash');
  let member;
  let action;
  if (existing) {
    if (existing.workspaceId)
      throw new AppError(409, 'ACCOUNT_ALREADY_LINKED', 'This email already belongs to a cashbook account.');
    if (existing.currency !== actor.currency)
      throw new AppError(409, 'CURRENCY_MISMATCH', `This account uses ${existing.currency}. All family accounts must use ${actor.currency}.`);
    member = await User.findOneAndUpdate(
      { _id: existing._id, $or: [{ workspaceId: { $exists: false } }, { workspaceId: null }] },
      { $set: { workspaceId: actor.workspaceId, role: data.role || 'admin', isActive: true } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!member)
      throw new AppError(409, 'ACCOUNT_ALREADY_LINKED', 'This account was linked by another administrator.');
    action = data.role === 'cashier' ? 'cashier_linked' : 'admin_linked';
  } else {
    if (!data.password)
      throw new AppError(400, 'PASSWORD_REQUIRED', 'Enter a password for this new account.', {
        password: 'A password is required for a new account.',
      });
    member = await User.create({
      name: data.name,
      email: data.email,
      passwordHash: await hashPassword(data.password),
      currency: actor.currency,
      timezone: actor.timezone,
      workspaceId: actor.workspaceId,
      role: data.role || 'admin',
    });
    action = data.role === 'cashier' ? 'cashier_created' : 'admin_created';
  }
  await ActivityLog.create({
    workspaceId: actor.workspaceId,
    actorId: actor._id,
    actorName: actor.name,
    targetUserId: member._id,
    targetUserName: member.name,
    action,
    details: { email: member.email, role: member.role },
  });
  return {
    id: String(member._id),
    name: member.name,
    email: member.email,
    role: member.role,
    createdAt: member.createdAt,
    linkedExistingAccount: action === 'admin_linked' || action === 'cashier_linked',
  };
}

export async function updateTeamMember(actor, memberId, data) {
  if (!mongoose.Types.ObjectId.isValid(memberId))
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This login account was not found.');
  const member = await User.findOne({
    _id: memberId,
    workspaceId: actor.workspaceId,
    role: { $in: ['admin', 'cashier'] },
  }).select('+passwordHash');
  if (!member)
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This login account was not found or cannot be edited.');

  const roleChanged = member.role !== data.role;
  const emailChanged = member.email !== data.email;
  const passwordChanged = Boolean(data.password);
  const update = { name: data.name, email: data.email, role: data.role };
  const revokeSessions = roleChanged || emailChanged || passwordChanged;
  if (passwordChanged) update.passwordHash = await hashPassword(data.password);
  if (revokeSessions) update.authVersion = (member.authVersion || 0) + 1;

  let updated;
  const memberFilter = { _id: member._id, workspaceId: actor.workspaceId, role: { $in: ['admin', 'cashier'] } };
  if (member.authVersion === undefined) memberFilter.$or = [{ authVersion: { $exists: false } }, { authVersion: 0 }];
  else memberFilter.authVersion = member.authVersion;
  try {
    updated = await User.findOneAndUpdate(
      memberFilter,
      { $set: update },
      { returnDocument: 'after', runValidators: true },
    );
  } catch (error) {
    if (error.code === 11000)
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Another login account already uses this email address.');
    throw error;
  }
  if (!updated) throw new AppError(409, 'ACCOUNT_CHANGED', 'This login account changed. Refresh and try again.');
  if (revokeSessions) {
    await Session.deleteMany({ userId: member._id }).catch(() =>
      logger.warn('Old team member sessions will be rejected by auth version'),
    );
  }
  await ActivityLog.create({
    workspaceId: actor.workspaceId,
    actorId: actor._id,
    actorName: actor.name,
    targetUserId: updated._id,
    targetUserName: updated.name,
    action: passwordChanged ? 'user_password_reset' : 'user_updated',
    details: { email: updated.email, role: updated.role, passwordReset: passwordChanged },
  });
  return publicUser(updated);
}

export async function setTeamMemberStatus(actor, memberId, isActive) {
  if (!mongoose.Types.ObjectId.isValid(memberId))
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This login account was not found.');
  const member = await User.findOne({
    _id: memberId,
    workspaceId: actor.workspaceId,
    role: { $in: ['admin', 'cashier'] },
  }).lean();
  if (!member)
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This login account was not found or cannot be changed.');
  if (actor.role === 'admin' && member.role !== 'cashier')
    throw new AppError(403, 'FORBIDDEN', 'Admins can only enable or disable Cashier accounts.');
  if ((member.isActive !== false) === isActive)
    return publicUser(member);

  const statusFilter = { _id: member._id, workspaceId: actor.workspaceId };
  if (member.authVersion === undefined) statusFilter.$or = [{ authVersion: { $exists: false } }, { authVersion: 0 }];
  else statusFilter.authVersion = member.authVersion;
  const updated = await User.findOneAndUpdate(
    statusFilter,
    { $set: { isActive }, $inc: { authVersion: 1 } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw new AppError(409, 'ACCOUNT_CHANGED', 'This login account changed. Refresh and try again.');
  await Session.deleteMany({ userId: member._id }).catch(() =>
    logger.warn('Old team member sessions will be rejected by auth version'),
  );
  await ActivityLog.create({
    workspaceId: actor.workspaceId,
    actorId: actor._id,
    actorName: actor.name,
    targetUserId: updated._id,
    targetUserName: updated.name,
    action: isActive ? 'user_enabled' : 'user_disabled',
    details: { email: updated.email, role: updated.role },
  });
  return publicUser(updated);
}

export async function deleteTeamMember(actor, memberId) {
  if (!mongoose.Types.ObjectId.isValid(memberId))
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This login account was not found.');
  const member = await User.findOne({
    _id: memberId,
    workspaceId: actor.workspaceId,
    role: { $in: ['admin', 'cashier'] },
  }).lean();
  if (!member)
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'This login account was not found or cannot be deleted.');
  await User.deleteOne({ _id: member._id, workspaceId: actor.workspaceId });
  await Session.deleteMany({ userId: member._id }).catch(() =>
    logger.warn('Deleted team member sessions cleanup deferred'),
  );
  await ActivityLog.create({
    workspaceId: actor.workspaceId,
    actorId: actor._id,
    actorName: actor.name,
    targetUserId: member._id,
    targetUserName: member.name,
    action: 'user_deleted',
    details: { email: member.email, role: member.role, ledgerEntriesPreserved: true },
  });
  return { id: String(member._id), deleted: true, ledgerEntriesPreserved: true };
}

export async function changePassword(userId, data) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || !(await verifyPassword(data.currentPassword, user.passwordHash)))
    throw new AppError(400, 'WRONG_PASSWORD', 'Your current password is incorrect.', {
      currentPassword: 'Your current password is incorrect.',
    });
  const passwordHash = await hashPassword(data.newPassword);
  const nextVersion = user.authVersion + 1;
  const session = await makeSession({ _id: user._id, authVersion: nextVersion });
  let updated;
  try {
    // One atomic comparison switches the password and revokes every older session.
    updated = await User.findOneAndUpdate(
      { _id: userId, authVersion: user.authVersion, passwordHash: user.passwordHash },
      { $set: { passwordHash }, $inc: { authVersion: 1 } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw new AppError(409, 'AUTH_CHANGED', 'Your account changed. Sign in again.');
  } catch (error) {
    await discardPending(session.token);
    throw error;
  }
  await Session.deleteMany({ userId, authVersion: { $lt: nextVersion } }).catch(() =>
    logger.warn('Old session cleanup deferred to expiry'),
  );
  return { user: publicUser(updated), ...session };
}
export async function logoutEverywhere(userId) {
  const user = await User.findByIdAndUpdate(
    userId,
    { $inc: { authVersion: 1 } },
    { returnDocument: 'after' },
  );
  if (user)
    await Session.deleteMany({ userId, authVersion: { $lt: user.authVersion } }).catch(() =>
      logger.warn('Revoked session cleanup deferred to expiry'),
    );
}
export const deleteSession = (sessionId) => Session.deleteOne({ _id: sessionId });
export async function updateProfile(userId, data) {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: data },
    { returnDocument: 'after', runValidators: true },
  );
  if (user.role === 'super_admin')
    await WorkspaceSetting.updateOne({ workspaceId: user.workspaceId }, { $set: { timezone: data.timezone } });
  return publicUser(user);
}

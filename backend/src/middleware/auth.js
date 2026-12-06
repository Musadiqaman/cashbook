import { Session, User } from '../models/index.js';
import { sha256 } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { env } from '../config/env.js';
export const cookieName = env.NODE_ENV === 'production' ? '__Host-cb_session' : 'cb_session';
export const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
};
export async function requireAuth(req, res, next) {
  const token = req.cookies[cookieName];
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  let session = await Session.findOne({
    tokenHash: sha256(token),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!session)
    throw new AppError(401, 'UNAUTHENTICATED', 'Your session expired. Please sign in again.');

  // Upgrade an active v2 seven-day session once, including the browser cookie.
  // New v3 sessions already have a 365-day lifetime and are not extended here.
  if (session.createdAt && session.expiresAt.getTime() - session.createdAt.getTime() <= 8 * 86400000) {
    const upgradedExpiry = new Date(session.createdAt.getTime() + 365 * 86400000);
    const upgraded = await Session.updateOne(
      { _id: session._id, expiresAt: session.expiresAt },
      { $set: { expiresAt: upgradedExpiry } },
    );
    if (upgraded.modifiedCount) {
      session = { ...session, expiresAt: upgradedExpiry };
      res.cookie(cookieName, token, { ...cookieOptions, expires: upgradedExpiry });
    }
  }
  let user = await User.findById(session.userId).lean();
  if (!user || user.authVersion !== session.authVersion)
    throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in again.');
  if (user.isActive === false)
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This login account has been disabled. Contact your administrator.');

  // Existing installations are upgraded on first authenticated use. Only the
  // first legacy account is promoted; other legacy users must be linked by it.
  if (!user.workspaceId) {
    const superAdmin = await User.findOne({ role: 'super_admin' }).lean();
    if (!superAdmin) {
      try {
        user = await User.findOneAndUpdate(
          { _id: user._id, $or: [{ workspaceId: { $exists: false } }, { workspaceId: null }] },
          { $set: { workspaceId: 'family', role: 'super_admin' } },
          { returnDocument: 'after', runValidators: true },
        ).lean();
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
      if (!user) user = await User.findById(session.userId).lean();
    }
    if (!user?.workspaceId)
      throw new AppError(
        403,
        'NOT_IN_WORKSPACE',
        'This account is not linked to the family cashbook. Ask the Super Admin to add it.',
      );
  }
  if (!user.role)
    user = await User.findByIdAndUpdate(user._id, { $set: { role: 'admin' } }, { new: true }).lean();
  req.user = user;
  req.session = session;
  req.sessionToken = token;
  next();
}
export function requireSuperAdmin(req, res, next) {
  if (req.user?.role !== 'super_admin')
    throw new AppError(403, 'FORBIDDEN', 'Only the Super Admin can manage family member accounts.');
  next();
}

export function requireNotCashier(req, res, next) {
  if (req.user?.role === 'cashier')
    throw new AppError(403, 'FORBIDDEN', 'Cashier accounts can only record cash entries and view their own activity logs.');
  next();
}

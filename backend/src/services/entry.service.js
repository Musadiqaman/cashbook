import mongoose from 'mongoose';
import { Entry, AuditEvent, ActivityLog, User, Brother, WorkspaceSetting } from '../models/index.js';
import { AppError } from '../utils/errors.js';
import { sha256, sign, equal } from '../utils/crypto.js';
import { categories } from '../validators/entry.validator.js';

const asId = (value) => (value ? String(value) : null);

export function publicEntry(entry) {
  const brotherId = entry.memberId || entry.userId;
  const brotherName = entry.memberName || entry.userName || entry.creatorName || 'Account';
  return {
    id: String(entry._id),
    type: entry.type,
    amountMinor: entry.amountMinor,
    userId: String(entry.userId),
    memberId: brotherId ? String(brotherId) : null,
    userName: brotherName,
    memberName: brotherName,
    createdByName: entry.creatorName || null,
    title: entry.title,
    category: entry.category,
    imageCount: entry.imageCount ?? entry.images?.length ?? 0,
    occurredOn: entry.occurredOn,
    version: entry.version,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    status: entry.status || 'posted',
    deletedAt: entry.deletedAt || null,
    deletedByName: entry.deletedByName || null,
  };
}

export function brotherEntryFilter(brothers) {
  const brotherIds = brothers.map((brother) => brother._id);
  const legacyUserIds = brothers.filter((brother) => brother.legacyUserId).map((brother) => brother.legacyUserId);
  const clauses = [{ memberId: { $in: brotherIds } }];
  if (legacyUserIds.length) {
    clauses.push({ memberId: { $in: legacyUserIds } });
    clauses.push({ memberId: { $exists: false }, userId: { $in: legacyUserIds } });
  }
  return { status: 'posted', $or: clauses };
}

export function filterFor(brothers, query) {
  const filter = brotherEntryFilter(brothers);
  if (query.type) filter.type = query.type;
  if (query.category) filter.category = query.category;
  if (query.reference) filter.reference = query.reference;
  if (query.from || query.to)
    filter.occurredOn = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  return filter;
}

function scopeFor(brothers, query) {
  const { cursor, ...filter } = query;
  const ids = brothers.flatMap((brother) => [asId(brother._id), asId(brother.legacyUserId)].filter(Boolean));
  return sha256(JSON.stringify({ memberIds: ids.sort(), ...filter }));
}

export async function workspaceBrothers(actor) {
  return Brother.find({ workspaceId: actor.workspaceId })
    .select('_id name legacyUserId active deleted createdAt')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
}

function selectedBrothers(brothers, brotherId) {
  if (!brotherId) return brothers;
  const selected = brothers.filter((brother) => String(brother._id) === brotherId);
  if (!selected.length)
    throw new AppError(404, 'BROTHER_NOT_FOUND', 'This account is not in your cashbook.');
  return selected;
}

async function resolveBrother(actor, requestedId, allowArchived = false, allowDeleted = false) {
  if (!requestedId)
    throw new AppError(400, 'BROTHER_REQUIRED', 'Select the account this entry belongs to.', {
      memberId: 'Select an account.',
    });
  const filter = { _id: requestedId, workspaceId: actor.workspaceId };
  if (!allowArchived) filter.active = true;
  if (!allowDeleted) filter.deleted = { $ne: true };
  const brother = await Brother.findOne(filter).select('_id name active deleted').lean();
  if (!brother)
    throw new AppError(400, 'INVALID_MEMBER', 'Select a valid account from this cashbook.', {
      memberId: 'Select a valid account.',
    });
  return brother;
}

function packCursor(entry, scope) {
  const body = Buffer.from(JSON.stringify({ date: entry.occurredOn, id: String(entry._id), scope })).toString('base64url');
  return `${body}.${sign(`cursor:${body}`)}`;
}

export async function listEntries(actor, query) {
  const brothers = selectedBrothers(await workspaceBrothers(actor), query.memberId);
  const filter = filterFor(brothers, query), scope = scopeFor(brothers, query);
  if (query.cursor) {
    try {
      const [body, mac, ...extra] = query.cursor.split('.');
      if (extra.length || !equal(mac, sign(`cursor:${body}`))) throw new Error();
      const decoded = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (decoded.scope !== scope || !/^\d{4}-\d{2}-\d{2}$/.test(decoded.date) || !/^[a-f\d]{24}$/.test(decoded.id)) throw new Error();
      const comparison = query.sort === 'desc' ? '$lt' : '$gt';
      filter.$and = [{ $or: [
        { occurredOn: { [comparison]: decoded.date } },
        { occurredOn: decoded.date, _id: { [comparison]: new mongoose.Types.ObjectId(decoded.id) } },
      ] }];
    } catch {
      throw new AppError(400, 'INVALID_CURSOR', 'This page link is no longer valid. Reset the filters.');
    }
  }
  const sortDirection = query.sort === 'desc' ? -1 : 1;
  const rows = await Entry.find(filter).select('-images').sort({ occurredOn: sortDirection, _id: sortDirection }).limit(query.limit + 1).maxTimeMS(5000).lean();
  const hasMore = rows.length > query.limit, items = rows.slice(0, query.limit);
  const names = new Map();
  for (const brother of brothers) {
    names.set(String(brother._id), brother.name);
    if (brother.legacyUserId) names.set(String(brother.legacyUserId), brother.name);
  }
  return {
    items: items.map((entry) => {
      const brotherKey = String(entry.memberId || entry.userId);
      const brother = brothers.find((item) => String(item._id) === brotherKey || String(item.legacyUserId) === brotherKey);
      return publicEntry({ ...entry, memberId: brother?._id || entry.memberId || entry.userId, memberName: brother?.name || names.get(brotherKey) || 'Account' });
    }),
    nextCursor: hasMore ? packCursor(items.at(-1), scope) : null,
    hasMore,
  };
}


export async function listTrash(actor, query) {
  const accounts = selectedBrothers(await workspaceBrothers(actor), query.memberId);
  const accountIds = accounts.map((account) => account._id);
  const legacyUserIds = accounts.filter((account) => account.legacyUserId).map((account) => account.legacyUserId);
  const memberClauses = [{ memberId: { $in: accountIds } }];
  if (legacyUserIds.length) {
    memberClauses.push({ memberId: { $in: legacyUserIds } });
    memberClauses.push({ memberId: { $exists: false }, userId: { $in: legacyUserIds } });
  }
  const filter = { status: 'trashed', $or: memberClauses };
  if (query.type) filter.type = query.type;
  if (query.category) filter.category = query.category;
  if (query.reference) filter.reference = query.reference;
  if (query.from || query.to) {
    filter.occurredOn = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }

  const rows = await Entry.find(filter)
    .select('-images')
    .sort({ deletedAt: -1, _id: -1 })
    .skip(query.offset || 0)
    .limit(query.limit + 1)
    .maxTimeMS(5000)
    .lean();
  const hasMore = rows.length > query.limit;
  const items = rows.slice(0, query.limit);
  const names = new Map();
  for (const account of accounts) {
    names.set(String(account._id), account.name);
    if (account.legacyUserId) names.set(String(account.legacyUserId), account.name);
  }
  const creators = await User.find({
    _id: { $in: items.map((entry) => entry.userId) },
    workspaceId: actor.workspaceId,
  }).select('_id name').lean();
  const creatorNames = new Map(creators.map((creator) => [String(creator._id), creator.name]));

  return {
    items: items.map((entry) => {
      const accountKey = String(entry.memberId || entry.userId);
      const account = accounts.find((item) =>
        String(item._id) === accountKey || String(item.legacyUserId) === accountKey);
      return publicEntry({
        ...entry,
        memberId: account?._id || entry.memberId || entry.userId,
        memberName: account?.name || names.get(accountKey) || 'Account',
        creatorName: creatorNames.get(String(entry.userId)) || null,
      });
    }),
    hasMore,
  };
}

const MAX_EDIT_VERSION = 1000;
function replay(existing, inputHash, brother) {
  if (existing.inputHash !== inputHash)
    throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request key was already used for a different entry.');
  return { entry: publicEntry({ ...existing, memberId: brother._id, memberName: brother.name }), replayed: true };
}

async function assertEntryWindowOpen(user) {
  const setting = await WorkspaceSetting.findOne({ workspaceId: user.workspaceId }).lean();
  if (!setting?.entryLockEnabled) return;
  const timezone = setting.timezone || user.timezone || 'Asia/Karachi';
  const now = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  const start = setting.entryLockStart || '20:00', end = setting.entryLockEnd || '08:00';
  const blocked = start < end ? now >= start && now < end : now >= start || now < end;
  if (blocked) throw new AppError(403, 'ENTRY_WINDOW_CLOSED', `Entries are disabled between ${start} and ${end} (${timezone}).`);
}

function logEntry(actor, action, entry, extra = {}) {
  const brotherId = entry.memberId || entry.userId;
  const brotherName = entry.memberName || entry.userName || 'Account';
  return ActivityLog.create({
    workspaceId: actor.workspaceId,
    actorId: actor._id,
    actorName: actor.name,
    targetUserName: brotherName,
    entryId: entry._id,
    action,
    details: {
      title: entry.title,
      type: entry.type,
        amountMinor: entry.amountMinor,
      memberId: String(brotherId),
      memberName: brotherName,
      imageCount: entry.imageCount ?? entry.images?.length ?? 0,
      ...extra,
    },
  });
}

export async function createEntry(user, input, idempotencyKey) {
  const brother = await resolveBrother(user, input.memberId);
  const payload = { ...input, memberId: brother._id, imageCount: input.images?.length || 0 };
  const inputHash = sha256(JSON.stringify(payload));
  const existing = await Entry.findOne({ userId: user._id, idempotencyKey }).lean();
  if (existing) {
    const logged = await ActivityLog.exists({ workspaceId: user.workspaceId, entryId: existing._id, action: 'entry_created' });
    if (!logged) await logEntry(user, 'entry_created', { ...existing, memberId: brother._id, memberName: brother.name });
    return replay(existing, inputHash, brother);
  }
  await assertEntryWindowOpen(user);
  const stillActive = await Brother.exists({ _id: brother._id, workspaceId: user.workspaceId, active: true });
  if (!stillActive) throw new AppError(409, 'ACCOUNT_REMOVED', 'This account is being removed. Refresh and choose another account.');
  const _id = new mongoose.Types.ObjectId(), now = new Date();
  const entry = new Entry({
    ...payload,
    _id,
    userId: user._id,
    reference: `CB-${_id.toString().toUpperCase()}`,
    idempotencyKey,
    inputHash,
    status: 'posted',
    version: 1,
    createdAt: now,
    updatedAt: now,
  });
  entry.history = [{ action: 'create', after: publicEntry({ ...entry.toObject(), memberName: brother.name }), version: 1, createdAt: now }];
  try {
    await entry.save();
  } catch (error) {
    if (error.code === 11000) {
      const found = await Entry.findOne({ userId: user._id, idempotencyKey }).lean();
      if (found) {
        const logged = await ActivityLog.exists({ workspaceId: user.workspaceId, entryId: found._id, action: 'entry_created' });
        if (!logged) await logEntry(user, 'entry_created', { ...found, memberId: brother._id, memberName: brother.name });
        return replay(found, inputHash, brother);
      }
    }
    throw error;
  }
  await logEntry(user, 'entry_created', { ...entry.toObject(), memberName: brother.name });
  return { entry: publicEntry({ ...entry.toObject(), memberName: brother.name }), replayed: false };
}

async function existingEntry(actor, id, includeImages = false) {
  const query = Entry.findById(id);
  if (!includeImages) query.select('-images');
  const entry = await query.lean();
  if (!entry) throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
  const memberKey = entry.memberId || entry.userId;
  const [creator, brother] = await Promise.all([
    User.findOne({ _id: entry.userId, workspaceId: actor.workspaceId }).select('_id name').lean(),
    Brother.findOne({
      workspaceId: actor.workspaceId,
      $or: [{ _id: memberKey }, { legacyUserId: memberKey }],
    }).select('_id name').lean(),
  ]);
  if (!brother) throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
  return { ...entry, memberId: brother._id, creatorName: creator?.name || null, memberName: brother.name };
}

function conflict() {
  return new AppError(409, 'VERSION_CONFLICT', 'This entry changed. Refresh the list before trying again.');
}

export async function editEntry(actor, id, input) {
  const entry = await existingEntry(actor, id);
  await assertEntryWindowOpen(actor);
  if (entry.status !== 'posted') throw new AppError(409, 'ENTRY_NOT_ACTIVE', 'This entry is no longer active.');
  if (entry.version !== input.version) throw conflict();
  if (entry.version >= MAX_EDIT_VERSION) throw new AppError(409, 'HISTORY_LIMIT', 'This entry reached its revision limit.');
  const { version, ...changes } = input;
  const requestedMemberId = changes.memberId || String(entry.memberId);
  const keepArchivedAccount = String(requestedMemberId) === String(entry.memberId);
  const brother = await resolveBrother(actor, requestedMemberId, keepArchivedAccount, keepArchivedAccount);
  changes.memberId = brother._id;
  if (changes.category && !categories[changes.type || entry.type].includes(changes.category))
    throw new AppError(400, 'INVALID_CATEGORY', 'Choose a valid category for this entry.');
  if (changes.images) changes.imageCount = changes.images.length;
  const now = new Date();
  const after = publicEntry({ ...entry, ...changes, memberName: brother.name, version: version + 1, updatedAt: now });
  const updated = await Entry.findOneAndUpdate(
    { _id: id, userId: entry.userId, status: 'posted', version },
    { $set: { ...changes, updatedAt: now }, $inc: { version: 1 }, $push: {
      history: { action: 'edit', before: publicEntry(entry), after, version: version + 1, createdAt: now },
    } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw conflict();
  await logEntry(actor, 'entry_updated', { ...updated.toObject(), memberName: brother.name }, {
    previousAmountMinor: entry.amountMinor,
    previousTitle: entry.title,
  });
  return publicEntry({ ...updated.toObject(), memberName: brother.name });
}

export async function deleteEntry(actor, id) {
  const entry = await existingEntry(actor, id);
  if (entry.status !== 'posted')
    throw new AppError(409, 'ENTRY_NOT_ACTIVE', 'Only active entries can be moved to Trash.');
  const now = new Date();
  const after = {
    ...entry,
    status: 'trashed',
    deletedAt: now,
    deletedBy: actor._id,
    deletedByName: actor.name,
    version: entry.version + 1,
    updatedAt: now,
  };
  const updated = await Entry.findOneAndUpdate(
    { _id: id, userId: entry.userId, status: 'posted', version: entry.version },
    {
      $set: {
        status: 'trashed',
        deletedAt: now,
        deletedBy: actor._id,
        deletedByName: actor.name,
        updatedAt: now,
      },
      $inc: { version: 1 },
      $push: {
        history: {
          action: 'trash',
          before: publicEntry(entry),
          after: publicEntry(after),
          version: entry.version + 1,
          createdAt: now,
        },
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw conflict();
  await logEntry(actor, 'entry_trashed', { ...updated.toObject(), memberName: entry.memberName });
  return { id: String(id), trashed: true };
}

export async function restoreEntry(actor, id) {
  const entry = await existingEntry(actor, id);
  if (entry.status !== 'trashed')
    throw new AppError(409, 'ENTRY_NOT_TRASHED', 'This entry is not in Trash.');
  const now = new Date();
  const after = { ...entry, status: 'posted', deletedAt: null, deletedByName: null, version: entry.version + 1, updatedAt: now };
  const updated = await Entry.findOneAndUpdate(
    { _id: id, userId: entry.userId, status: 'trashed', version: entry.version },
    {
      $set: { status: 'posted', updatedAt: now },
      $unset: { deletedAt: 1, deletedBy: 1, deletedByName: 1 },
      $inc: { version: 1 },
      $push: {
        history: {
          action: 'restore',
          before: publicEntry(entry),
          after: publicEntry(after),
          version: entry.version + 1,
          createdAt: now,
        },
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw conflict();
  await logEntry(actor, 'entry_restored', { ...updated.toObject(), memberName: entry.memberName });
  return { id: String(id), restored: true };
}

export async function permanentlyDeleteEntry(actor, id) {
  const entry = await existingEntry(actor, id);
  if (entry.status !== 'trashed')
    throw new AppError(409, 'ENTRY_NOT_TRASHED', 'Move this entry to Trash before permanently deleting it.');
  const result = await Entry.deleteOne({
    _id: id,
    userId: entry.userId,
    status: 'trashed',
    version: entry.version,
  });
  if (!result.deletedCount) throw conflict();
  await logEntry(actor, 'entry_permanently_deleted', entry);
  return { id: String(id), deleted: true, permanentlyDeleted: true };
}

export async function entryImages(actor, id) {
  const entry = await Entry.findById(id).select('memberId userId images').lean();
  if (!entry) throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
  const memberKey = entry.memberId || entry.userId;
  const brother = await Brother.findOne({
    workspaceId: actor.workspaceId,
    $or: [{ _id: memberKey }, { legacyUserId: memberKey }],
  }).select('_id').lean();
  if (!brother) throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
  return { id: String(entry._id), images: (entry.images || []).map((image) => ({ name: image.name, contentType: image.contentType, data: image.data })) };
}

export async function entryHistory(actor, id) {
  const brothers = await workspaceBrothers(actor);
  const filter = brotherEntryFilter(brothers);
  const entry = await Entry.findOne({ _id: id, ...filter }).select('+history -images').slice('history', -50).lean();
  if (!entry) throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
  const creator = await User.findOne({ _id: entry.userId, workspaceId: actor.workspaceId }).select('name').lean();
  const key = String(entry.memberId || entry.userId);
  const brother = brothers.find((item) => String(item._id) === key || String(item.legacyUserId) === key);
  const legacy = await AuditEvent.find({ userId: entry.userId, entryId: entry._id }).sort({ createdAt: -1 }).limit(50).maxTimeMS(5000).lean();
  const events = [...legacy, ...(entry.history || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || (b.version || 0) - (a.version || 0)).slice(0, 50);
  return {
    entry: publicEntry({ ...entry, memberId: brother?._id || entry.memberId, memberName: brother?.name || 'Account', creatorName: creator?.name }),
    events: events.map((event) => ({ id: String(event._id), action: event.action, before: event.before, after: event.after, reason: event.reason, createdAt: event.createdAt })),
    limit: 50,
  };
}

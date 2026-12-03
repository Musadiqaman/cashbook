import { ActivityLog, Brother } from '../models/index.js';
import { AppError } from '../utils/errors.js';
export async function listActivity(actor, query) {
  const filter = { workspaceId: actor.workspaceId };
  if (actor.role === 'cashier') {
    filter.actorId = actor._id;
  } else if (query.memberId) {
    const brother = await Brother.findOne({ _id: query.memberId, workspaceId: actor.workspaceId }).select('_id legacyUserId').lean();
    if (!brother) throw new AppError(404, 'BROTHER_NOT_FOUND', 'This brother is not in your family ledger.');
    const ids = [String(brother._id)];
    if (brother.legacyUserId) ids.push(String(brother.legacyUserId));
    filter['details.memberId'] = { $in: ids };
  }
  const items = await ActivityLog.find(filter).sort({ createdAt: -1, _id: -1 }).limit(query.limit).maxTimeMS(5000).lean();
  return {
    items: items.map((item) => ({
      id: String(item._id),
      actorId: String(item.actorId),
      actorName: item.actorName,
      targetUserId: item.targetUserId ? String(item.targetUserId) : null,
      targetUserName: item.targetUserName || null,
      entryId: item.entryId ? String(item.entryId) : null,
      action: item.action,
      details: item.details || {},
      createdAt: item.createdAt,
    })),
  };
}

import { Brother, Entry } from '../models/index.js';
import { AppError } from '../utils/errors.js';
import { MAX_TOTAL } from '../utils/money.js';
import { addDays, dayCount } from '../utils/dates.js';
import { brotherEntryFilter } from './entry.service.js';
const moneySum = (type) => ({ $sum: { $cond: [{ $eq: ['$type', type] }, { $toDecimal: '$amountMinor' }, { $toDecimal: 0 }] } });
const totalGroup = () => ({ $group: { _id: null, inMinor: moneySum('in'), outMinor: moneySum('out'), count: { $sum: 1 } } });
function safeTotal(value = 0) {
  const result = Number(value.toString());
  if (!Number.isSafeInteger(result) || Math.abs(result) > MAX_TOTAL)
    throw new AppError(422, 'REPORT_RANGE_LIMIT', 'These totals exceed the supported reporting range.');
  return result;
}
function summary(row = {}) { return { inMinor: safeTotal(row.inMinor), outMinor: safeTotal(row.outMinor), count: safeTotal(row.count) }; }
export async function dashboard(actor, range) {
  const allBrothers = await Brother.find({ workspaceId: actor.workspaceId, active: true })
    .select('_id name legacyUserId')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  let brothers = allBrothers;
  if (range.memberId) {
    brothers = allBrothers.filter((brother) => String(brother._id) === range.memberId);
    if (!brothers.length) throw new AppError(404, 'BROTHER_NOT_FOUND', 'This brother is not in your family ledger.');
  }
  const entryFilter = brotherEntryFilter(brothers);
  const days = dayCount(range.from, range.to);
  const current = { $gte: range.from, $lte: range.to };
  const prior = { $gte: addDays(range.from, -days), $lt: range.from };
  const [results, lifetimeRows, periodRows] = await Promise.all([
    Entry.aggregate([
      { $match: entryFilter },
      { $project: { memberId: 1, userId: 1, type: 1, amountMinor: 1, occurredOn: 1 } },
      { $facet: {
        lifetime: [totalGroup()],
        period: [{ $match: { occurredOn: current } }, totalGroup()],
        previous: [{ $match: { occurredOn: prior } }, totalGroup()],
        daily: [{ $match: { occurredOn: current } }, { $group: { _id: { date: '$occurredOn', type: '$type' }, total: { $sum: { $toDecimal: '$amountMinor' } } } }],
      } },
    ]).option({ maxTimeMS: 10000 }),
    Entry.aggregate([
      { $match: entryFilter },
      { $group: { _id: { $ifNull: ['$memberId', '$userId'] }, inMinor: moneySum('in'), outMinor: moneySum('out'), count: { $sum: 1 } } },
    ]).option({ maxTimeMS: 10000 }),
    Entry.aggregate([
      { $match: { ...entryFilter, occurredOn: current } },
      { $group: { _id: { $ifNull: ['$memberId', '$userId'] }, inMinor: moneySum('in'), outMinor: moneySum('out'), count: { $sum: 1 } } },
    ]).option({ maxTimeMS: 10000 }),
  ]);
  const data = results[0] || {};
  const lifetime = summary(data.lifetime?.[0]), period = summary(data.period?.[0]), previous = summary(data.previous?.[0]);
  const lifetimeMap = new Map(lifetimeRows.map((row) => [String(row._id), summary(row)]));
  const periodMap = new Map(periodRows.map((row) => [String(row._id), summary(row)]));
  const series = new Map();
  for (let i = 0; i < days; i++) {
    const date = addDays(range.from, i);
    series.set(date, { date, inMinor: 0, outMinor: 0 });
  }
  for (const row of data.daily || []) {
    const dateRow = series.get(row._id.date);
    if (dateRow) dateRow[row._id.type === 'in' ? 'inMinor' : 'outMinor'] = safeTotal(row.total);
  }
  const combine = (map, keys) => {
    const rows = keys.map((key) => map.get(key)).filter(Boolean);
    return {
      inMinor: safeTotal(rows.reduce((sum, row) => sum + row.inMinor, 0)),
      outMinor: safeTotal(rows.reduce((sum, row) => sum + row.outMinor, 0)),
      count: safeTotal(rows.reduce((sum, row) => sum + row.count, 0)),
    };
  };
  const memberTotals = (brother) => {
    const keys = [String(brother._id), brother.legacyUserId ? String(brother.legacyUserId) : null].filter(Boolean);
    const all = combine(lifetimeMap, keys);
    const currentPeriod = combine(periodMap, keys);
    return {
      id: String(brother._id), name: brother.name,
      inMinor: currentPeriod.inMinor, outMinor: currentPeriod.outMinor, count: currentPeriod.count,
      balanceMinor: all.inMinor - all.outMinor,
    };
  };
  return {
    range,
    memberId: range.memberId || null,
    currency: actor.currency,
    balanceMinor: lifetime.inMinor - lifetime.outMinor,
    lifetime,
    period,
    previous,
    series: [...series.values()],
    members: brothers.map(memberTotals),
  };
}

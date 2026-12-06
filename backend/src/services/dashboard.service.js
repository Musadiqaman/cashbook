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
  const allBrothers = await Brother.find({ workspaceId: actor.workspaceId })
    .select('_id name legacyUserId active deleted')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  let brothers = allBrothers;
  if (range.memberId) {
    brothers = allBrothers.filter((brother) => String(brother._id) === range.memberId);
    if (!brothers.length) throw new AppError(404, 'BROTHER_NOT_FOUND', 'This account is not in your cashbook.');
  }
  const entryFilter = brotherEntryFilter(brothers);
  const allTime = range.allTime === 'true';
  const days = allTime ? 0 : dayCount(range.from, range.to);
  const current = allTime ? null : { $gte: range.from, $lte: range.to };
  const prior = allTime ? null : { $gte: addDays(range.from, -days), $lt: range.from };
  const periodStages = allTime ? [totalGroup()] : [{ $match: { occurredOn: current } }, totalGroup()];
  const previousStages = allTime ? [{ $match: { _id: { $exists: false } } }, totalGroup()] : [{ $match: { occurredOn: prior } }, totalGroup()];
  const seriesStages = allTime
    ? [
        { $group: { _id: { month: { $substrBytes: ['$occurredOn', 0, 7] }, type: '$type' }, total: { $sum: { $toDecimal: '$amountMinor' } } } },
        { $sort: { '_id.month': 1 } },
      ]
    : [
        { $match: { occurredOn: current } },
        { $group: { _id: { date: '$occurredOn', type: '$type' }, total: { $sum: { $toDecimal: '$amountMinor' } } } },
      ];
  const accountPeriodStages = allTime ? [] : [{ $match: { occurredOn: current } }];
  const [results, periodRows] = await Promise.all([
    Entry.aggregate([
      { $match: entryFilter },
      { $project: { memberId: 1, userId: 1, type: 1, amountMinor: 1, occurredOn: 1 } },
      { $facet: {
        lifetime: [totalGroup()],
        period: periodStages,
        previous: previousStages,
        daily: seriesStages,
      } },
    ]).option({ maxTimeMS: 10000 }),
    Entry.aggregate([
      { $match: entryFilter },
      ...accountPeriodStages,
      { $group: { _id: { $ifNull: ['$memberId', '$userId'] }, inMinor: moneySum('in'), outMinor: moneySum('out'), count: { $sum: 1 } } },
    ]).option({ maxTimeMS: 10000 }),
  ]);
  const data = results[0] || {};
  const lifetime = summary(data.lifetime?.[0]), period = summary(data.period?.[0]), previous = summary(data.previous?.[0]);
  const periodMap = new Map(periodRows.map((row) => [String(row._id), summary(row)]));
  const series = new Map();
  if (!allTime) {
    for (let i = 0; i < days; i++) {
      const date = addDays(range.from, i);
      series.set(date, { date, inMinor: 0, outMinor: 0 });
    }
  }
  for (const row of data.daily || []) {
    const date = allTime ? `${row._id.month}-01` : row._id.date;
    const dateRow = series.get(date) || (allTime ? { date, inMinor: 0, outMinor: 0 } : null);
    if (dateRow) {
      dateRow[row._id.type === 'in' ? 'inMinor' : 'outMinor'] = safeTotal(row.total);
      series.set(date, dateRow);
    }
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
    const currentPeriod = combine(periodMap, keys);
    return {
      id: String(brother._id), name: brother.name,
      inMinor: currentPeriod.inMinor, outMinor: currentPeriod.outMinor, count: currentPeriod.count,
      balanceMinor: currentPeriod.inMinor - currentPeriod.outMinor,
      active: brother.active !== false,
      deleted: brother.deleted === true,
    };
  };
  return {
    range,
    memberId: range.memberId || null,
    currency: actor.currency,
    balanceMinor: period.inMinor - period.outMinor,
    lifetime,
    period,
    previous,
    series: [...series.values()],
    seriesGranularity: allTime ? 'month' : 'day',
    members: brothers.map(memberTotals),
  };
}

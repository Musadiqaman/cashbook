export const formatMoney = (minor, currency = 'PKR', compact = false) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: compact ? 0 : 2,
    maximumFractionDigits: compact ? 1 : 2,
    ...(compact ? { notation: 'compact' } : {}),
  }).format(minor / 100);
export const amountString = (minor) =>
  `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
export const dateLabel = (value, short = false) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: short ? 'short' : 'long',
    ...(short ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
const pakistanTimezone = 'Asia/Karachi';

function validTimestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function pakistanDateTimeLabel(value) {
  const date = validTimestamp(value);
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: pakistanTimezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date).replace(/\b(am|pm)\b/gi, (part) => part.toUpperCase());
}

export function entryDateTimeLabel(entry, short = false) {
  const label = dateLabel(entry.occurredOn, short);
  const timestamp = validTimestamp(entry.createdAt);
  if (!timestamp) return label;

  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: pakistanTimezone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(timestamp);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: pakistanTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(timestamp);
  const part = (type) => parts.find((item) => item.type === type).value;
  const recordedOn = `${part('year')}-${part('month')}-${part('day')}`;
  // Keep the selected ledger date; an entry can be recorded on a different day.
  const recordedLabel = recordedOn === entry.occurredOn
    ? time
    : `Recorded ${dateLabel(recordedOn, short && recordedOn.slice(0, 4) === entry.occurredOn.slice(0, 4))}, ${time}`;
  return `${label} · ${recordedLabel}`;
}
export const today = (timezone = 'Asia/Karachi') =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function addDays(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
export const chartColors = [
  '#3a9975',
  '#99c8a5',
  '#e8b873',
  '#83aac2',
  '#b5a4d0',
  '#e49a85',
  '#a6b16d',
  '#6e9189',
];

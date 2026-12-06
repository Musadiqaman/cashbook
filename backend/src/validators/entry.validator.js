import { z } from 'zod';
import { isDate, dayCount, today } from '../utils/dates.js';
import { AppError, parse } from '../utils/errors.js';
import { toMinor } from '../utils/money.js';
export const categories = {
  in: ['Sales', 'Salary', 'Freelance', 'Investment', 'Refund', 'Gift', 'Other income'],
  out: ['Expenses', 'Supplies', 'Rent', 'Utilities', 'Transport', 'Food', 'Shopping', 'Health', 'Shop expenses', 'Other expense'],
};
const date = z.string()
  .refine(isDate, 'Enter a valid date.')
  .refine((v) => v >= '2000-01-01', 'Use a date from the year 2000 onwards.');
const imageSchema = z.object({
  name: z.string().trim().min(1).max(120),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z.string().max(820000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Upload a valid image.'),
}).strict();
const fields = {
  type: z.enum(['in', 'out']),
  amount: z.string(),
  title: z.string().trim().min(2, 'Add a short description.').max(100),
  category: z.string().trim().max(40).optional(),
  memberId: z.string().regex(/^[a-f\d]{24}$/i, 'Select a valid account.').optional(),
  occurredOn: date.optional(),
  images: z.array(imageSchema).max(4, 'You can attach up to four images.').optional(),
};
const imageLimit = (value) => !value.images || value.images.reduce((sum, image) => sum + image.data.length, 0) <= 3200000;
export const createSchema = z.object(fields).strict().refine(imageLimit, { message: 'The combined image size is too large. Please use smaller images.', path: ['images'] });
export const editSchema = z.object({ ...fields, version: z.number().int().min(1) }).strict().refine(imageLimit, { message: 'The combined image size is too large. Please use smaller images.', path: ['images'] });
export const keySchema = z.string().uuid('A valid Idempotency-Key UUID is required.');
export const idSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid entry ID.');
export const querySchema = z.object({
  type: z.enum(['in', 'out']).optional(),
  sort: z.enum(['asc', 'desc']).default('asc'),
  memberId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid member.').optional(),
  from: date.optional(),
  to: date.optional(),
  category: z.string().trim().max(40).optional(),
  reference: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]*$/).max(40).optional(),
  cursor: z.string().max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
}).strict().refine((v) => !v.from || !v.to || v.from <= v.to, {
  message: 'The start date must come before the end date.', path: ['from'],
});
export const rangeSchema = z.object({
  from: date.optional(),
  to: date.optional(),
  memberId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  allTime: z.enum(['true']).optional(),
}).strict().superRefine((value, context) => {
  if (value.allTime === 'true') {
    if (value.from || value.to) context.addIssue({ code: 'custom', message: 'All Time cannot be combined with date bounds.', path: ['from'] });
    return;
  }
  if (!value.from || !value.to) {
    context.addIssue({ code: 'custom', message: 'Choose both a start and end date.', path: ['from'] });
    return;
  }
  if (value.from > value.to || dayCount(value.from, value.to) > 366)
    context.addIssue({ code: 'custom', message: 'Choose a date range of up to 366 days.', path: ['from'] });
});
export function entryInput(schema, body, user) {
  const data = parse(schema, body);
  const amountMinor = toMinor(data.amount);
  const { amount, version, occurredOn, ...rest } = data;
  const category = data.category || (version ? undefined : categories[data.type][0]);
  if (category && !categories[data.type].includes(category))
    throw new AppError(400, 'INVALID_CATEGORY', 'Choose a valid category for this entry.', { category: 'Choose a valid category.' });
  if (occurredOn && user.role === 'cashier')
    throw new AppError(403, 'DATE_ENTRY_FORBIDDEN', 'Cashier accounts cannot choose an entry date.');
  if (occurredOn && occurredOn > today(user.timezone))
    throw new AppError(400, 'FUTURE_ENTRY_DATE', 'Entry date cannot be in the future.', { occurredOn: 'Choose today or an earlier date.' });
  return {
    ...rest,
    ...(category ? { category } : {}),
    amountMinor,
    ...(version
      ? { version, ...(occurredOn ? { occurredOn } : {}) }
      : { images: data.images || [], note: '', occurredOn: occurredOn || today(user.timezone) }),
  };
}

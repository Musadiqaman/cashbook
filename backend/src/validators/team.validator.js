import { z } from 'zod';
import { name, email, password } from './auth.validator.js';
export const createBrotherSchema = z.object({ name }).strict();
export const updateBrotherSchema = z.object({ name }).strict();
export const createAdminSchema = z.object({
  name,
  email,
  password: password.optional(),
  role: z.enum(['admin', 'cashier']).default('admin'),
}).strict();
export const updateAdminSchema = z.object({ name, email, role: z.enum(['admin', 'cashier']), password: password.optional() }).strict();
export const accountStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const activityQuerySchema = z.object({
  memberId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();
export const workspaceSettingsSchema = z.object({
  entryLockEnabled: z.boolean(),
  entryLockStart: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  entryLockEnd: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
}).strict().refine((value) => !value.entryLockEnabled || value.entryLockStart !== value.entryLockEnd, {
  message: 'Start and end times must be different.', path: ['entryLockEnd'],
});

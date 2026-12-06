import * as auth from '../services/auth.service.js';
import * as team from '../services/team.service.js';
import * as activity from '../services/activity.service.js';
import { parse } from '../utils/errors.js';
import { createAdminSchema, createBrotherSchema, updateBrotherSchema, updateAdminSchema, activityQuerySchema } from '../validators/team.validator.js';
export const members = async (req, res) =>
  res.json({ members: await team.listBrothers(req.user.workspaceId) });
export const createBrother = async (req, res) =>
  res.status(201).json({ member: await team.createBrother(req.user, parse(createBrotherSchema, req.body)) });
export const updateBrother = async (req, res) =>
  res.json({ member: await team.updateBrother(req.user, req.params.id, parse(updateBrotherSchema, req.body)) });
export const archiveBrother = async (req, res) =>
  res.json(await team.archiveBrother(req.user, req.params.id));
export const accounts = async (req, res) =>
  res.json({ accounts: await auth.listMembers(req.user.workspaceId) });
export const createAccount = async (req, res) =>
  res.status(201).json({ account: await auth.createAdmin(req.user, parse(createAdminSchema, req.body)) });
export const updateAccount = async (req, res) =>
  res.json({ account: await auth.updateTeamMember(req.user, req.params.id, parse(updateAdminSchema, req.body)) });
export const logs = async (req, res) =>
  res.json(await activity.listActivity(req.user, parse(activityQuerySchema, req.query)));

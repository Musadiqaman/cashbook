import * as service from '../services/workspace-settings.service.js';
import { parse } from '../utils/errors.js';
import { workspaceSettingsSchema } from '../validators/team.validator.js';
export const get = async (req, res) => res.json(await service.getWorkspaceSettings(req.user));
export const update = async (req, res) => res.json(await service.updateWorkspaceSettings(req.user, parse(workspaceSettingsSchema, req.body)));

import * as service from '../services/entry.service.js';
import { parse } from '../utils/errors.js';
import { createSchema, editSchema, keySchema, idSchema, querySchema, entryInput } from '../validators/entry.validator.js';
export async function list(req, res) {
  res.json(await service.listEntries(req.user, parse(querySchema, req.query)));
}
export async function create(req, res) {
  const result = await service.createEntry(
    req.user,
    entryInput(createSchema, req.body, req.user),
    parse(keySchema, req.get('Idempotency-Key')),
  );
  res.status(result.replayed ? 200 : 201).json(result);
}
export const edit = async (req, res) =>
  res.json({ entry: await service.editEntry(req.user, parse(idSchema, req.params.id), entryInput(editSchema, req.body, req.user)) });
export const remove = async (req, res) =>
  res.json(await service.deleteEntry(req.user, parse(idSchema, req.params.id)));
export const trash = async (req, res) =>
  res.json(await service.listTrash(req.user, parse(querySchema, req.query)));
export const restore = async (req, res) =>
  res.json(await service.restoreEntry(req.user, parse(idSchema, req.params.id)));
export const permanentlyRemove = async (req, res) =>
  res.json(await service.permanentlyDeleteEntry(req.user, parse(idSchema, req.params.id)));
export const history = async (req, res) =>
  res.json(await service.entryHistory(req.user, parse(idSchema, req.params.id)));

export const images = async (req, res) =>
  res.json(await service.entryImages(req.user, parse(idSchema, req.params.id)));

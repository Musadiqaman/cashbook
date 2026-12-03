import { dashboard } from '../services/dashboard.service.js';
import { parse } from '../utils/errors.js';
import { today } from '../utils/dates.js';
import { rangeSchema } from '../validators/entry.validator.js';
export async function overview(req, res) {
  const to = today(req.user.timezone);
  const range = parse(rangeSchema, { from: to, to, ...req.query });
  res.json(await dashboard(req.user, range));
}

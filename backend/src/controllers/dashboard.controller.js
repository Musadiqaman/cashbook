import { dashboard } from '../services/dashboard.service.js';
import { parse } from '../utils/errors.js';
import { today } from '../utils/dates.js';
import { rangeSchema } from '../validators/entry.validator.js';
export async function overview(req, res) {
  const currentDay = today(req.user.timezone);
  const input = { ...req.query };
  if (input.allTime === 'true') {
    delete input.from;
    delete input.to;
  } else {
    input.from = input.from || currentDay;
    input.to = input.to || currentDay;
  }
  const range = parse(rangeSchema, input);
  res.json(await dashboard(req.user, range));
}

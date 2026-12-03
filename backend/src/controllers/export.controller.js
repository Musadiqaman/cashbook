import { exportPdf } from '../services/export.service.js';
import { parse } from '../utils/errors.js';
import { querySchema } from '../validators/entry.validator.js';
export async function download(req, res) {
  const pdf = await exportPdf(req.user, parse(querySchema, req.query));
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="family-cashbook-transactions.pdf"',
    'Cache-Control': 'no-store',
  }).send(pdf);
}

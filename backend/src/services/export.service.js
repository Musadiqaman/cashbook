import { Entry, Brother } from '../models/index.js';
import { filterFor } from './entry.service.js';
import { AppError } from '../utils/errors.js';
import { toDecimal } from '../utils/money.js';

const safeText = (value) => String(value ?? '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\x20-\x7E]/g, '')
  .replaceAll('\\', '\\\\')
  .replaceAll('(', '\\(')
  .replaceAll(')', '\\)');
const commaDecimal = (minor) => {
  const [whole, fraction] = toDecimal(Math.abs(minor)).split('.');
  return `${minor < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
};
const pdfText = (text, x, y, size = 9, font = 'F1', color = '0.18 0.23 0.21') =>
  `BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${safeText(text)}) Tj ET\n`;
const rect = (x, y, width, height, color) => `${color} rg ${x} ${y} ${width} ${height} re f\n`;

function makePdf(pages) {
  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
  const pageIds = [];
  let nextId = 5;
  for (const content of pages) {
    const pageId = nextId++;
    const contentId = nextId++;
    pageIds.push(pageId);
    const stream = Buffer.from(content, 'latin1');
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream.toString('latin1')}\nendstream`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  let output = '%PDF-1.4\n%Cashbook PDF\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = Buffer.byteLength(output, 'latin1');
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output, 'latin1');
  output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) output += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(output, 'latin1');
}

async function reportRows(user, query) {
  if (query.cursor) throw new AppError(400, 'INVALID_EXPORT', 'Remove the page cursor when exporting.');
  const brothers = await Brother.find({ workspaceId: user.workspaceId }).select('_id name legacyUserId').lean();
  let selected = brothers;
  if (query.memberId) {
    selected = brothers.filter((brother) => String(brother._id) === query.memberId);
    if (!selected.length) throw new AppError(404, 'BROTHER_NOT_FOUND', 'This account is not in your cashbook.');
  }
  const rows = await Entry.find(filterFor(selected, query)).select('-images').sort({ occurredOn: -1, _id: -1 }).limit(10001).maxTimeMS(10000).lean();
  if (rows.length > 10000)
    throw new AppError(422, 'EXPORT_LIMIT', 'This export is over 10,000 entries. Choose a smaller date range.');
  const names = new Map();
  for (const brother of selected) {
    names.set(String(brother._id), brother.name);
    if (brother.legacyUserId) names.set(String(brother.legacyUserId), brother.name);
  }
  return {
    memberName: query.memberId ? selected[0].name : 'All accounts',
    rows: rows.map((entry) => ({ ...entry, memberName: names.get(String(entry.memberId || entry.userId)) || 'Account' })),
  };
}

export async function exportPdf(user, query) {
  const { rows, memberName } = await reportRows(user, query);
  const totalIn = rows.filter((row) => row.type === 'in').reduce((sum, row) => sum + row.amountMinor, 0);
  const totalOut = rows.filter((row) => row.type === 'out').reduce((sum, row) => sum + row.amountMinor, 0);
  const rangeLabel = query.from || query.to ? `${query.from || 'Start'} to ${query.to || 'Today'}` : 'All dates';
  const currencyLabel = user.currency === 'PKR' ? 'Rs' : user.currency;
  const pages = [];

  // Larger text needs slightly taller rows, so fewer entries fit on each page.
  const perPage = 24;
  const pageCount = Math.max(1, Math.ceil(rows.length / perPage));

  for (let page = 0; page < pageCount; page++) {
    const pageRows = rows.slice(page * perPage, (page + 1) * perPage);
    let content = '';
    content += rect(0, 724, 612, 68, '0.07 0.31 0.23');
    content += pdfText('RAFIQUE SONS', 38, 761, 20, 'F2', '1 1 1');
    content += pdfText('TRANSACTION REPORT', 38, 740, 10, 'F2', '0.82 0.93 0.88');
    content += pdfText(`Page ${page + 1} of ${pageCount}`, 520, 758, 8.5, 'F1', '1 1 1');
    content += pdfText(memberName, 38, 699, 13, 'F2', '0.12 0.20 0.17');
    content += pdfText(rangeLabel, 38, 681, 9, 'F1', '0.40 0.46 0.43');

    if (page === 0) {
      content += rect(38, 625, 168, 40, '0.91 0.96 0.93');
      content += rect(222, 625, 168, 40, '0.98 0.93 0.90');
      content += rect(406, 625, 168, 40, '0.94 0.95 0.94');
      content += pdfText('TOTAL CASH IN', 50, 649, 8, 'F2', '0.25 0.43 0.34');
      content += pdfText(`${currencyLabel} ${commaDecimal(totalIn)}`, 50, 633, 13, 'F2', '0.10 0.42 0.29');
      content += pdfText('TOTAL CASH OUT', 234, 649, 8, 'F2', '0.54 0.34 0.27');
      content += pdfText(`${currencyLabel} ${commaDecimal(totalOut)}`, 234, 633, 13, 'F2', '0.64 0.34 0.24');
      content += pdfText('NET BALANCE', 418, 649, 8, 'F2', '0.35 0.39 0.37');
      content += pdfText(`${currencyLabel} ${commaDecimal(totalIn - totalOut)}`, 418, 633, 13, 'F2', '0.15 0.22 0.19');
    }

    const tableTop = page === 0 ? 603 : 655;
    content += rect(38, tableTop - 25, 536, 25, '0.07 0.31 0.23');
    content += pdfText('DATE', 46, tableTop - 17, 12.5, 'F2', '1 1 1');
    content += pdfText('TYPE', 111, tableTop - 17, 12.5, 'F2', '1 1 1');
    content += pdfText('DESCRIPTION / CATEGORY', 176, tableTop - 17, 12.5, 'F2', '1 1 1');
    content += pdfText('ACCOUNT', 388, tableTop - 17, 12.5, 'F2', '1 1 1');
    content += pdfText('AMOUNT', 510, tableTop - 17, 12.5, 'F2', '1 1 1');

    let y = tableTop - 43;
    if (!pageRows.length) {
      content += pdfText('No transactions match the selected filters.', 48, y, 11, 'F1', '0.43 0.48 0.45');
    }

    pageRows.forEach((entry, index) => {
      if (index % 2 === 0) content += rect(38, y - 8, 536, 20, '0.96 0.98 0.97');
      content += pdfText(entry.occurredOn, 46, y, 12.5, 'F1', '0.25 0.30 0.28');
      content += pdfText(entry.type === 'in' ? 'Cash in' : 'Cash out', 111, y, 12.5, 'F2', entry.type === 'in' ? '0.12 0.46 0.32' : '0.67 0.36 0.27');
      content += pdfText(String(entry.title).slice(0, 34), 176, y, 12.5, 'F2', '0.17 0.23 0.20');
      const subline = `${entry.category || ''}${entry.imageCount ? ` | ${entry.imageCount} image(s)` : ''}`;
      content += pdfText(subline.slice(0, 30), 176, y - 10, 12.5, 'F1', '0.48 0.53 0.50');
      content += pdfText(String(entry.memberName).slice(0, 20), 388, y, 12.5, 'F1', '0.25 0.30 0.28');

      const amount = `${currencyLabel} ${commaDecimal(entry.amountMinor)}`;
      content += pdfText(amount, Math.max(475, 565 - amount.length * 4.8), y, 12.5, 'F2', entry.type === 'in' ? '0.12 0.46 0.32' : '0.67 0.36 0.27');
      y -= 21;
    });

    content += `0.84 0.88 0.85 RG 38 48 m 574 48 l S\n`;
    content += pdfText('Rafiq Songs | Generated report', 38, 32, 8, 'F1', '0.48 0.53 0.50');
    content += pdfText(`${rows.length} transaction(s)`, 500, 32, 8, 'F1', '0.48 0.53 0.50');
    pages.push(content);
  }

  return makePdf(pages);
}

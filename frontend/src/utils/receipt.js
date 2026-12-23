import { dateLabel, formatMoney } from './format.js';

function escapeReceiptText(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

// Reserve the popup inside the user's click/submit event, before any async work.
export function openReceiptWindow(pending = false) {
  let printWindow;
  try {
    printWindow = window.open('', '_blank', 'width=420,height=720');
    if (pending && printWindow) {
      printWindow.document.title = 'RAFIQ SONS Receipt';
      if (printWindow.document.body) {
        printWindow.document.body.textContent = 'Saving transaction…';
      }
    }
    return printWindow || null;
  } catch {
    closeReceiptWindow(printWindow);
    return null;
  }
}

export function closeReceiptWindow(printWindow) {
  try {
    if (printWindow && !printWindow.closed) printWindow.close();
  } catch {
    // Never let a popup problem affect the save result.
  }
}

// Passing the reserved window prevents a second popup after the API request.
export function printEntryReceipt(entry, currency, notify, printWindow = openReceiptWindow()) {
  if (!printWindow || printWindow.closed) {
    notify('Allow pop-ups for Cashbook to print this receipt.', 'error');
    return;
  }
  const printFailed = () => {
    closeReceiptWindow(printWindow);
    notify('Could not open the receipt print dialog. Please try printing again.', 'error');
  };
  try {
    const type = entry.type === 'in' ? 'CASH IN' : 'CASH OUT';
    const amount = `${entry.type === 'in' ? '+' : '−'}${formatMoney(entry.amountMinor, currency)}`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>RAFIQ SONS Receipt</title><style>
      @page{size:80mm auto;margin:0}
      *{box-sizing:border-box}
      html,body{width:80mm;min-width:80mm;margin:0;padding:0;background:#fff;color:#111;font-family:Arial,Helvetica,sans-serif}
      body{font-size:11px}
      .receipt{width:72mm;margin:0 auto;padding:4mm 0 5mm}
      h1{font-size:19px;line-height:1.15;text-align:center;font-weight:800;letter-spacing:.3px;margin:0 0 3px;text-transform:uppercase}
      .sub{font-size:10px;text-align:center;letter-spacing:.7px;margin:0 0 5mm}
      .rule{border-top:1px dashed #222;margin:3mm 0}
      .type{text-align:center;font-size:11px;font-weight:800;letter-spacing:1px;margin:0 0 2mm}
      .amount{text-align:center;font-size:24px;line-height:1.2;font-weight:800;margin:3mm 0 5mm;overflow-wrap:anywhere}
      .line{display:flex;justify-content:space-between;align-items:flex-start;gap:3mm;border-top:1px dashed #777;padding:2.8mm 0;font-size:11px;line-height:1.3}
      .line span{flex:0 0 25mm}
      .line strong{flex:1;text-align:right;overflow-wrap:anywhere}
      .foot{border-top:1px dashed #222;margin-top:4mm;padding-top:3mm;text-align:center;font-size:9px}
      @media screen{body{background:#e8e8e8;padding:12px 0}.receipt{background:#fff;padding:5mm;box-shadow:0 2px 14px #0002}}
      @media print{html,body{width:80mm;margin:0;padding:0}.receipt{width:72mm;margin:0 auto;padding:3mm 0 4mm;box-shadow:none}}
    </style></head><body><main class="receipt"><h1>RAFIQ SONS</h1><div class="sub">TRANSACTION RECEIPT</div><div class="rule"></div><div class="type">${type}</div><div class="amount">${escapeReceiptText(amount)}</div>
    <div class="line"><span>Description</span><strong>${escapeReceiptText(entry.title)}</strong></div>
    <div class="line"><span>Account</span><strong>${escapeReceiptText(entry.memberName || entry.userName || 'Account')}</strong></div>
    <div class="line"><span>Entry date</span><strong>${escapeReceiptText(dateLabel(entry.occurredOn))}</strong></div>
    <div class="foot">Thank you · RAFIQ SONS</div></main></body></html>`;
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.setTimeout(() => {
      if (printWindow.closed) {
        printFailed();
        return;
      }
      try {
        printWindow.print();
      } catch {
        printFailed();
      }
    }, 450);
  } catch {
    printFailed();
  }
}

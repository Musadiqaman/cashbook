import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Eye, Pencil, Trash2, ArrowRight, Receipt, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, queryString } from '../../services/api.js';
import { dateLabel, formatMoney, today } from '../../utils/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOnline } from '../../hooks/useOnline.js';
import { MemberSelect } from '../MemberSelect.jsx';
import { DateRangeFilter } from '../DateRangeFilter.jsx';
import { Button, Dialog, EmptyState, ErrorState, FormError, Skeleton } from '../UI.jsx';
import { useToast } from '../Toast.jsx';
import { EntryForm } from './EntryForm.jsx';
import { ImageViewer } from '../ImageViewer.jsx';
function escapeReceiptText(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function printEntryReceipt(entry, currency, notify) {
  const printWindow = window.open('', '_blank', 'width=420,height=720');
  if (!printWindow) {
    notify('Allow pop-ups for Cashbook to print this receipt.', 'error');
    return;
  }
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
  printWindow.setTimeout(() => printWindow.print(), 450);
}

export function EntryTable({ entries = [], loading = false, error, retry, compact = false }) {
  const { user } = useAuth(),
    online = useOnline(),
    notify = useToast(),
    client = useQueryClient();
  const [editing, setEditing] = useState(null),
    [viewing, setViewing] = useState(null),
    [activeImage, setActiveImage] = useState(null),
    [deleting, setDeleting] = useState(null);
  const imagesQuery = useQuery({
    queryKey: ['entry-images', viewing?.id],
    queryFn: ({ signal }) => api(`/entries/${viewing.id}/images`, { signal }),
    enabled: !!viewing?.id && viewing.imageCount > 0,
  });
  const deleteMutation = useMutation({
    mutationFn: () => api(`/entries/${deleting.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      client.invalidateQueries({ queryKey: ['entries'] });
      client.invalidateQueries({ queryKey: ['trash'] });
      client.invalidateQueries({ queryKey: ['dashboard'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      notify('Entry moved to Trash.');
    },
  });
  const canManage = () => user.role !== 'cashier';
  if (loading)
    return <div className="table-skeleton" role="status" aria-label="Loading transactions">{[1, 2, 3, 4].map((n) => <Skeleton key={n} />)}</div>;
  if (error) return <ErrorState error={error} retry={retry} />;
  if (!entries.length)
    return <EmptyState title="No entries found" message="New cash in and cash out entries will appear here." action={<Link to="/cash-in" className="button secondary">Add an entry <ArrowRight size={16} /></Link>} />;
  return (
    <>
      <div className={`table-scroll ${compact ? 'compact' : ''}`}>
        <table className="entry-table">
          <thead><tr><th scope="col">Description</th><th scope="col">Account</th><th scope="col" className="date-col">Date</th><th scope="col" className="amount-col">Amount</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <div className="entry-description">
                    <span className={`direction-icon ${entry.type}`}>{entry.type === 'in' ? <ArrowDownLeft size={19} /> : <ArrowUpRight size={19} />}</span>
                    <div><strong>{entry.title}</strong><small>{entry.type === 'in' ? 'Cash in' : 'Cash out'}{entry.imageCount ? ` · ${entry.imageCount} image${entry.imageCount > 1 ? 's' : ''}` : ''}<span className="mobile-date"> · {dateLabel(entry.occurredOn, true)}</span></small></div>
                  </div>
                </td>
                <td><span className="member-name">{entry.userName || 'Member'}</span></td>
                <td className="date-col">{dateLabel(entry.occurredOn, true)}</td>
                <td className={`amount-col amount-${entry.type}`}>{entry.type === 'in' ? '+' : '−'}{formatMoney(entry.amountMinor, user.currency)}</td>
                <td>
                  <div className="row-actions">
                    <button className="icon-button" onClick={() => setViewing(entry)} aria-label={`View ${entry.title}`}><Eye size={17} /></button>
                    <button className="icon-button receipt-action" onClick={() => printEntryReceipt(entry, user.currency, notify)} aria-label={`Print receipt for ${entry.title}`} title="Print receipt"><Receipt size={17} /></button>
                    {canManage(entry) && <>
                      <button className="icon-button edit-action" onClick={() => setEditing(entry)} disabled={!online} aria-label={`Edit ${entry.title}`}><Pencil size={16} /></button>
                      <button className="icon-button delete-action" onClick={() => { setDeleting(entry); deleteMutation.reset(); }} disabled={!online} aria-label={`Move ${entry.title} to Trash`}><Trash2 size={16} /></button>
                    </>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title="Edit entry" description="Update the entry details and date.">
        {editing && <EntryForm entry={editing} key={`${editing.id}-${editing.version}`} onSuccess={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title || 'Entry details'}>
        {viewing && <div className="entry-detail">
          <div className={`detail-amount ${viewing.type}`}>{viewing.type === 'in' ? '+' : '−'}{formatMoney(viewing.amountMinor, user.currency)}</div>
          <div className="detail-grid">
            <div><small>Description</small><strong>{viewing.title}</strong></div>
            <div><small>Account</small><strong>{viewing.memberName || viewing.userName || 'Account'}</strong></div>
            <div><small>Entry date</small><strong>{dateLabel(viewing.occurredOn)}</strong></div>
            <div><small>Type</small><strong>{viewing.type === 'in' ? 'Cash in' : 'Cash out'}</strong></div>
          </div>
        </div>}
        {viewing?.imageCount > 0 && <div className="entry-detail-images"><h3>Attachments</h3>{imagesQuery.isPending ? <p className="muted">Loading images…</p> : imagesQuery.isError ? <p className="field-error">{imagesQuery.error.message}</p> : <div className="image-preview-grid detail-image-grid">{(imagesQuery.data?.images || []).map((image, index) => <button type="button" className="detail-image-trigger" key={`${image.name}-${index}`} onClick={() => setActiveImage({ src: image.data, alt: image.name || `Entry attachment ${index + 1}` })}><img src={image.data} alt={image.name || `Entry attachment ${index + 1}`} /></button>)}</div>}</div>}
      </Dialog>
      <ImageViewer src={activeImage?.src} alt={activeImage?.alt || 'Entry attachment'} onClose={() => setActiveImage(null)} />
      <Dialog open={!!deleting} onClose={() => !deleteMutation.isPending && setDeleting(null)} title="Move this entry to Trash?" description="The entry will be removed from the cashbook but can be restored from Trash later.">
        {deleting && <div className="form-stack">
          <div className="void-summary"><strong>{deleting.title}</strong><span>{formatMoney(deleting.amountMinor, user.currency)}</span></div>
          <FormError error={deleteMutation.error} />
          <div className="dialog-footer">
            <Button variant="secondary" disabled={deleteMutation.isPending} onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" loading={deleteMutation.isPending} disabled={!online} onClick={() => deleteMutation.mutate()}><Trash2 size={16} /> Move to Trash</Button>
          </div>
        </div>}
      </Dialog>
    </>
  );
}
export function RecentEntries({ type, title = 'Recent transactions' }) {
  const { user } = useAuth();
  const currentDay = today(user.timezone);
  const [memberId, setMemberId] = useState('');
  const [sort, setSort] = useState('desc');
  const [dateRange, setDateRange] = useState(() => ({ period: 'today', from: currentDay, to: currentDay }));
  const query = useQuery({
    queryKey: ['entries', user.id, 'recent', type, memberId, sort, dateRange.from, dateRange.to],
    queryFn: ({ signal }) => api(`/entries?${queryString({ type, memberId, from: dateRange.from, to: dateRange.to, limit: 5, sort })}`, { signal }),
  });
  const resetFilters = () => {
    setMemberId('');
    setSort('desc');
    setDateRange({ period: 'today', from: currentDay, to: currentDay });
  };
  return (
    <section className="panel recent-panel recent-ledger-panel">
      <div className="panel-heading recent-heading">
        <div><h2>{title}</h2></div>
        <Link to={`/transactions?${queryString({ type, memberId, sort, from: dateRange.from, to: dateRange.to, allTime: dateRange.period === 'allTime' ? 'true' : '' })}`} className="text-link">View all <ArrowRight size={16} /></Link>
      </div>
      <div className="filters-top recent-filters-top">
        <div className="filter-actions ledger-filter-actions">
          <MemberSelect value={memberId} onChange={setMemberId} label="Account" />
          <label className="member-select sort-select"><span>Order</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="desc">Newest first</option><option value="asc">Oldest first</option></select></label>
          <DateRangeFilter value={dateRange} onChange={setDateRange} timezone={user.timezone} label="Date" />
          <Button variant="ghost" className="transaction-reset-button" onClick={resetFilters}><RotateCcw size={16} /> Reset filters</Button>
        </div>
      </div>
      <EntryTable entries={query.data?.items} loading={query.isPending} error={query.error} retry={query.refetch} compact />
    </section>
  );
}

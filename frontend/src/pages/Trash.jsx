import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Trash2, AlertTriangle, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, queryString } from '../services/api.js';
import { formatMoney, dateLabel } from '../utils/format.js';
import { MemberSelect } from '../components/MemberSelect.jsx';
import { Button, Dialog, EmptyState, ErrorState, FormError, Skeleton } from '../components/UI.jsx';
import { useToast } from '../components/Toast.jsx';
import { useOnline } from '../hooks/useOnline.js';

function deletedAtLabel(value, timezone) {
  if (!value) return 'Unknown';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString('en-GB', {
    timeZone: timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function TrashPage() {
  const { user } = useAuth();
  const notify = useToast();
  const online = useOnline();
  const client = useQueryClient();
  const [accountId, setAccountId] = useState('');
  const [offset, setOffset] = useState(0);
  const pageSize = 50;
  const [permanentEntry, setPermanentEntry] = useState(null);

  const query = useQuery({
    queryKey: ['trash', user.id, accountId, offset],
    queryFn: ({ signal }) => api(`/trash?${queryString({ memberId: accountId, limit: pageSize, offset })}`, { signal }),
  });

  const refreshLedger = () => {
    client.invalidateQueries({ queryKey: ['trash'] });
    client.invalidateQueries({ queryKey: ['entries'] });
    client.invalidateQueries({ queryKey: ['dashboard'] });
    client.invalidateQueries({ queryKey: ['activity'] });
  };

  const restoreMutation = useMutation({
    mutationFn: (id) => api(`/trash/${id}/restore`, { method: 'PATCH' }),
    onSuccess: () => {
      refreshLedger();
      notify('Entry restored successfully.');
    },
  });

  const permanentMutation = useMutation({
    mutationFn: (entry) => api(`/trash/${entry.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setPermanentEntry(null);
      refreshLedger();
      notify('Entry permanently deleted.');
    },
  });

  return (
    <div className="page trash-page">
      <div className="page-heading">
        <div>
          <h1>Trash</h1>
          <p>Restore deleted entries or permanently remove them.</p>
        </div>
        <MemberSelect value={accountId} onChange={(value) => { setAccountId(value); setOffset(0); }} label="Account" includeArchived />
      </div>
      <FormError error={restoreMutation.error} />

      <section className="panel transactions-panel">
        {query.isPending ? (
          <div className="table-skeleton" role="status" aria-label="Loading Trash">
            {[1, 2, 3, 4].map((number) => <Skeleton key={number} />)}
          </div>
        ) : query.isError ? (
          <ErrorState error={query.error} retry={query.refetch} />
        ) : !query.data.items.length ? (
          <EmptyState
            icon={Trash2}
            title={offset ? 'No more entries on this page' : 'Trash is empty'}
            message={offset ? 'There are no older entries on this page.' : 'Entries you move to Trash will appear here. You can restore them whenever needed.'}
            action={offset ? <Button variant="secondary" onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous page</Button> : null}
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="entry-table">
                <thead>
                  <tr>
                    <th scope="col">Description</th>
                    <th scope="col">Account</th>
                    <th scope="col">Deleted on</th>
                    <th scope="col" className="amount-col">Amount</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <div className="entry-description">
                          <span className={`direction-icon ${entry.type}`}>
                            {entry.type === 'in' ? <ArrowDownLeft size={19} /> : <ArrowUpRight size={19} />}
                          </span>
                          <div>
                            <strong>{entry.title}</strong>
                            <small>
                              {entry.type === 'in' ? 'Cash in' : 'Cash out'}
                              {entry.category ? ` · ${entry.category}` : ''}
                              <span className="mobile-date"> · {dateLabel(entry.occurredOn, true)}</span>
                            </small>
                          </div>
                        </div>
                      </td>
                      <td><span className="member-name">{entry.memberName || 'Account'}</span></td>
                      <td>
                        <span>{deletedAtLabel(entry.deletedAt, user.timezone)}</span>
                        {entry.deletedByName && <small className="trash-deleted-by">by {entry.deletedByName}</small>}
                      </td>
                      <td className={`amount-col amount-${entry.type}`}>
                        {entry.type === 'in' ? '+' : '−'}{formatMoney(entry.amountMinor, user.currency)}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="icon-button restore-action"
                            onClick={() => restoreMutation.mutate(entry.id)}
                            disabled={!online || restoreMutation.isPending}
                            aria-label={`Restore ${entry.title}`}
                            title="Restore entry"
                          >
                            <RotateCcw size={17} />
                          </button>
                          <button
                            className="icon-button delete-action"
                            onClick={() => { setPermanentEntry(entry); permanentMutation.reset(); }}
                            disabled={!online}
                            aria-label={`Permanently delete ${entry.title}`}
                            title="Delete permanently"
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <div><span>Page {Math.floor(offset / pageSize) + 1}</span><span className="muted"> · {query.data.items.length} entries</span></div>
              <div className="pagination-actions">
                <Button variant="secondary" disabled={offset === 0 || query.isFetching} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</Button>
                <Button variant="secondary" disabled={!query.data.hasMore || query.isFetching} onClick={() => setOffset(offset + pageSize)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </section>

      <Dialog
        open={!!permanentEntry}
        onClose={() => !permanentMutation.isPending && setPermanentEntry(null)}
        title="Permanently delete this entry?"
        description="This removes the entry and its attachments forever. It cannot be recovered."
      >
        {permanentEntry && (
          <div className="form-stack">
            <div className="void-summary">
              <strong>{permanentEntry.title}</strong>
              <span>{formatMoney(permanentEntry.amountMinor, user.currency)}</span>
            </div>
            <div className="form-error trash-warning" role="note">
              <AlertTriangle size={18} />
              <span>This action cannot be undone.</span>
            </div>
            <FormError error={permanentMutation.error} />
            <div className="dialog-footer">
              <Button variant="secondary" disabled={permanentMutation.isPending} onClick={() => setPermanentEntry(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={permanentMutation.isPending}
                disabled={!online}
                onClick={() => permanentMutation.mutate(permanentEntry)}
              >
                <Trash2 size={16} /> Delete permanently
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

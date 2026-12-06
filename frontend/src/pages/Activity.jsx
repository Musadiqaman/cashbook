import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowDownLeft, ArrowUpRight, UserPlus, Pencil, Trash2, RotateCcw, KeyRound, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, queryString } from '../services/api.js';
import { formatMoney } from '../utils/format.js';
import { MemberSelect } from '../components/MemberSelect.jsx';
import { EmptyState, ErrorState, Skeleton } from '../components/UI.jsx';
function actionLabel(item) {
  if (item.action === 'entry_created') return 'recorded an entry';
  if (item.action === 'entry_updated') return 'updated an entry';
  if (item.action === 'entry_deleted') return 'deleted an entry';
  if (item.action === 'entry_trashed') return 'moved an entry to Trash';
  if (item.action === 'entry_restored') return 'restored an entry from Trash';
  if (item.action === 'entry_permanently_deleted') return 'permanently deleted an entry';
  if (item.action === 'admin_created') return 'created an Admin account';
  if (item.action === 'admin_linked') return 'linked an existing Admin account';
  if (item.action === 'cashier_created') return 'created a cashier account';
  if (item.action === 'cashier_linked') return 'linked an existing cashier account';
  if (item.action === 'brother_created') return 'added an account to the ledger';
  if (item.action === 'account_updated') return 'renamed a ledger account';
  if (item.action === 'account_archived') return 'archived a ledger account';
  if (item.action === 'account_permanently_deleted') return 'permanently deleted a ledger account';
  if (item.action === 'user_updated') return 'updated a login account';
  if (item.action === 'user_password_reset') return 'reset a login account password';
  if (item.action === 'user_enabled') return 'enabled a login account';
  if (item.action === 'user_disabled') return 'disabled a login account';
  if (item.action === 'user_deleted') return 'permanently deleted a login account';
  return 'made a change';
}
function ActionIcon({ item }) {
  if (item.action === 'entry_created') return item.details?.type === 'out' ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />;
  if (item.action === 'entry_updated') return <Pencil size={18} />;
  if (['entry_deleted', 'entry_trashed', 'entry_permanently_deleted'].includes(item.action)) return <Trash2 size={18} />;
  if (item.action === 'entry_restored') return <RotateCcw size={18} />;
  if (item.action === 'account_updated') return <Pencil size={18} />;
  if (['account_archived', 'account_permanently_deleted', 'user_deleted'].includes(item.action)) return <Trash2 size={18} />;
  if (['user_updated', 'user_enabled', 'user_disabled'].includes(item.action)) return <UserRound size={18} />;
  if (item.action === 'user_password_reset') return <KeyRound size={18} />;
  if (item.action === 'brother_created' || item.action.startsWith('admin_') || item.action.startsWith('cashier_')) return <UserPlus size={18} />;
  return <Activity size={18} />;
}
export default function ActivityPage() {
  const { user } = useAuth();
  const [memberId, setMemberId] = useState('');
  const query = useQuery({
    queryKey: ['activity', user.id, memberId],
    queryFn: ({ signal }) => api(`/team/activity?${queryString({ memberId, limit: 100 })}`, { signal }),
  });
  return (
    <div className="page activity-page">
      <div className="page-heading"><div><h1>Activity Logs</h1><p>{user.role === 'cashier' ? 'Your recorded cash entries and actions.' : 'Record of changes made in the family cashbook.'}</p></div>{user.role !== 'cashier' && <MemberSelect value={memberId} onChange={setMemberId} label="Account" includeArchived />}</div>
      <section className="panel activity-panel">
        {query.isPending ? <div className="activity-loading">{[1, 2, 3, 4].map((number) => <Skeleton key={number} />)}</div> : query.isError ? <ErrorState error={query.error} retry={query.refetch} /> : !query.data.items.length ? <EmptyState icon={Activity} title="No activity yet" message="New entries and account changes will appear here." /> : (
          <ol className="activity-list">
            {query.data.items.map((item) => (
              <li key={item.id}>
                <span className={`activity-icon ${item.action}`}><ActionIcon item={item} /></span>
                <div className="activity-copy">
                  <p><strong>{item.actorName}</strong> {actionLabel(item)}{item.targetUserName && item.targetUserName !== item.actorName ? <> for <strong>{item.targetUserName}</strong></> : null}.</p>
                  {item.details?.title && <div className="activity-entry-detail"><span>{item.details.title}</span><b className={item.details.type === 'in' ? 'amount-in' : 'amount-out'}>{item.details.type === 'in' ? '+' : '−'}{formatMoney(item.details.amountMinor || 0, user.currency)}</b></div>}
                  {item.details?.email && <small>{item.details.email}</small>}
                  <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('en-GB', { timeZone: user.timezone })}</time>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

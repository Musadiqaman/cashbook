import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, ArrowRight, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { formatMoney } from '../utils/format.js';
import { EntryForm } from '../components/ledger/EntryForm.jsx';
import { RecentEntries } from '../components/ledger/EntryTable.jsx';
export default function CashPage({ type }) {
  const { user } = useAuth(), [draft, setDraft] = useState(0);
  const isCashier = user.role === 'cashier';
  const query = useQuery({
    queryKey: ['dashboard', user.id, 'current'],
    queryFn: ({ signal }) => api('/dashboard', { signal }),
    enabled: !isCashier,
  });
  const incoming = type === 'in', Icon = incoming ? ArrowDownLeft : ArrowUpRight;
  return (
    <div className={`page cash-page ${type}`}>
      <div className="page-heading">
        <div><h1>Cash {type}</h1><p>{isCashier ? 'Record a family cash transaction.' : 'Add a new entry to the family ledger.'}</p></div>
        {!isCashier && <Link to={incoming ? '/cash-out' : '/cash-in'} className="button secondary">Switch to cash {incoming ? 'out' : 'in'} <ArrowRight size={17} /></Link>}
      </div>
      <div className={`cash-grid ${isCashier ? 'cashier-cash-grid' : ''}`}>
        <section className="panel entry-panel">
          <div className="panel-heading"><div><h2>New cash {type} entry</h2></div><span className={`direction-icon ${type}`}><Icon size={21} /></span></div>
          <EntryForm type={type} onAmountChange={setDraft} />
        </section>
        {!isCashier && <aside className="cash-aside">
          <div className="balance-preview">
            <span className="balance-label"><Wallet size={18} /> Team balance</span>
            <strong>{query.data ? formatMoney(query.data.balanceMinor, user.currency) : '—'}</strong>
            <div className="balance-preview-rule" />
            <div className="preview-row"><span>This entry</span><b>{incoming ? '+' : '−'}{formatMoney(draft, user.currency)}</b></div>
            <div className="preview-row after"><span>After saving</span><b>{query.data ? formatMoney(query.data.balanceMinor + (incoming ? draft : -draft), user.currency) : '—'}</b></div>
          </div>
        </aside>}
      </div>
      {!isCashier && <RecentEntries type={type} title={`Recent cash ${type}`} />}
    </div>
  );
}

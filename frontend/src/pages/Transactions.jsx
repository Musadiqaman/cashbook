import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileDown, ArrowDownLeft, ChevronLeft, ChevronRight, Filter, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, queryString } from '../services/api.js';
import { Button } from '../components/UI.jsx';
import { useToast } from '../components/Toast.jsx';
import { EntryTable } from '../components/ledger/EntryTable.jsx';
import { MemberSelect } from '../components/MemberSelect.jsx';
const empty = { type: '', memberId: '', category: '', from: '', to: '' };
const categoryOptions = ['Sales', 'Salary', 'Freelance', 'Investment', 'Refund', 'Gift', 'Other income', 'Expenses', 'Shop expenses', 'Supplies', 'Rent', 'Utilities', 'Transport', 'Food', 'Shopping', 'Health', 'Other expense'];
export default function Transactions() {
  const { user } = useAuth(),
    notify = useToast(),
    [params] = useSearchParams();
  const [filters, setFilters] = useState({ ...empty, type: ['in', 'out'].includes(params.get('type')) ? params.get('type') : '', memberId: params.get('memberId') || '', category: params.get('category') || '' }),
    [stack, setStack] = useState(['']),
    [size, setSize] = useState(20),
    [exporting, setExporting] = useState(false),
    [expanded, setExpanded] = useState(false);
  const cursor = stack.at(-1),
    query = useQuery({
      queryKey: ['entries', user.id, 'list', filters, cursor, size],
      queryFn: ({ signal }) => api(`/entries?${queryString({ ...filters, limit: size, cursor })}`, { signal }),
    });
  const change = (name, value) => {
    setFilters((current) => ({ ...current, [name]: value }));
    setStack(['']);
  };
  const reset = () => { setFilters(empty); setStack(['']); };
  const exportPdf = async () => {
    setExporting(true);
    try {
      const blob = await api(`/export?${queryString(filters)}`, { blob: true });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url;
      link.download = 'family-cashbook-transactions.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('PDF report is ready.');
    } catch (error) { notify(error.message, 'error'); }
    finally { setExporting(false); }
  };
  return (
    <div className="page">
      <div className="page-heading">
        <div><h1>Transactions</h1><p>All family cash entries.</p></div>
        <div className="heading-actions"><Button variant="secondary" onClick={exportPdf} loading={exporting}><FileDown size={17} /> Export PDF</Button><Link to="/cash-in" className="button primary"><ArrowDownLeft size={18} /> New entry</Link></div>
      </div>
      <section className="panel transactions-panel">
        <div className="filters-top">
          <div className="segmented" aria-label="Entry type">
            {[['', 'All entries'], ['in', 'Cash in'], ['out', 'Cash out']].map(([value, label]) => <button key={value} onClick={() => change('type', value)} className={filters.type === value ? 'active' : ''} aria-pressed={filters.type === value}>{label}</button>)}
          </div>
          <div className="filter-actions transaction-filter-actions">
            <MemberSelect value={filters.memberId} onChange={(value) => change('memberId', value)} label="Account" />
            <label className="member-select category-select"><span>Category</span><select value={filters.category} onChange={(event) => change('category', event.target.value)}><option value="">All categories</option>{categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
            <button className={`filter-toggle ${expanded ? 'active' : ''}`} onClick={() => setExpanded(!expanded)} aria-expanded={expanded}><Filter size={17} /> Dates</button>
          </div>
        </div>
        {expanded && <div className="filters-expanded">
          <label>From<input type="date" min="2000-01-01" max={filters.to || undefined} value={filters.from} onChange={(event) => change('from', event.target.value)} /></label>
          <label>To<input type="date" min={filters.from || '2000-01-01'} value={filters.to} onChange={(event) => change('to', event.target.value)} /></label>
          <Button variant="ghost" onClick={reset}><RotateCcw size={16} /> Reset filters</Button>
        </div>}
        <EntryTable entries={query.data?.items} loading={query.isPending} error={query.error} retry={query.refetch} />
        <div className="pagination">
          <div><span>Page {stack.length}</span><span className="muted"> · {query.data?.items.length || 0} entries</span></div>
          <div className="pagination-actions">
            <label className="page-size"><span>Rows</span><select aria-label="Entries per page" value={size} onChange={(event) => { setSize(Number(event.target.value)); setStack(['']); }}>{[10, 20, 50].map((number) => <option key={number}>{number}</option>)}</select></label>
            <button className="icon-button bordered" disabled={stack.length === 1 || query.isFetching} aria-label="Previous page" onClick={() => setStack(stack.slice(0, -1))}><ChevronLeft size={18} /></button>
            <button className="icon-button bordered" disabled={!query.data?.nextCursor || query.isFetching} aria-label="Next page" onClick={() => setStack([...stack, query.data.nextCursor])}><ChevronRight size={18} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}

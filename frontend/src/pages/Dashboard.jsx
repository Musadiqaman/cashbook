import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { ArrowDownLeft, ArrowUpRight, Wallet, Users, CalendarDays, ChevronDown, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, queryString } from '../services/api.js';
import { addDays, today, dateLabel, formatMoney } from '../utils/format.js';
import { EmptyState, ErrorState, Skeleton } from '../components/UI.jsx';
import { MemberSelect } from '../components/MemberSelect.jsx';

function monthStart(date) { return `${date.slice(0, 7)}-01`; }
function monthEnd(date) {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}
function FlowChart({ data, currency, id }) {
  return (
    <div className="flow-chart" role="img" aria-label="Daily cash in and cash out across the selected period">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 15, right: 15, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`${id}-in`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-in)" stopOpacity={0.24} /><stop offset="100%" stopColor="var(--chart-in)" stopOpacity={0.01} /></linearGradient>
            <linearGradient id={`${id}-out`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-out)" stopOpacity={0.12} /><stop offset="100%" stopColor="var(--chart-out)" stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 5" />
          <XAxis dataKey="date" tickFormatter={(value) => dateLabel(value, true)} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={42} dy={10} />
          <YAxis tickFormatter={(value) => formatMoney(value, currency, true)} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={66} />
          <Tooltip labelFormatter={(value) => dateLabel(value)} formatter={(value, name) => [formatMoney(value, currency), name === 'inMinor' ? 'Cash in' : 'Cash out']} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--text)', boxShadow: 'var(--shadow)' }} />
          <Area type="monotone" dataKey="inMinor" stroke="var(--chart-in)" strokeWidth={2.5} fill={`url(#${id}-in)`} dot={{ r: 3, fill: 'var(--chart-in)' }} activeDot={{ r: 5, strokeWidth: 3 }} isAnimationActive={false} />
          <Area type="monotone" dataKey="outMinor" stroke="var(--chart-out)" strokeWidth={2.5} fill={`url(#${id}-out)`} dot={{ r: 3, fill: 'var(--chart-out)' }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const currentDay = today(user.timezone);
  const chartId = useId().replaceAll(':', '');
  const [period, setPeriod] = useState('today');
  const [memberId, setMemberId] = useState('');
  const [custom, setCustom] = useState({ from: currentDay, to: currentDay });
  const [dateOpen, setDateOpen] = useState(false);
  const ranges = {
    today: { from: currentDay, to: currentDay },
    yesterday: { from: addDays(currentDay, -1), to: addDays(currentDay, -1) },
    thisMonth: { from: monthStart(currentDay), to: currentDay },
    lastMonth: { from: monthStart(addDays(monthStart(currentDay), -1)), to: monthEnd(addDays(monthStart(currentDay), -1)) },
    custom,
  };
  const range = { ...ranges[period], ...(memberId ? { memberId } : {}) };
  const query = useQuery({
    queryKey: ['dashboard', user.id, range],
    queryFn: ({ signal }) => api(`/dashboard?${queryString(range)}`, { signal }),
  });
  const labels = { today: 'Today', yesterday: 'Yesterday', thisMonth: 'This month', lastMonth: 'Last month', custom: 'Custom dates' };
  const dateRangeLabel = `${dateLabel(range.from, true)}${range.from !== range.to ? ` – ${dateLabel(range.to, true)}` : ''}`;
  return (
    <div className="page dashboard dashboard-clean">
      <div className="page-heading">
        <div>
          <h1>Overview</h1>
          <p>Family cash balance at a glance.</p>
        </div>
        <div className="heading-actions">
          <Link to="/cash-out" className="button secondary"><ArrowUpRight size={18} /> Cash out</Link>
          <Link to="/cash-in" className="button primary"><ArrowDownLeft size={18} /> Cash in</Link>
        </div>
      </div>
      <div className="dashboard-filter-row dashboard-family-filters">
        <MemberSelect value={memberId} onChange={setMemberId} label="Account" />
        <div className="dashboard-date-picker">
          <button className={`date-filter-trigger ${dateOpen ? 'active' : ''}`} onClick={() => setDateOpen(!dateOpen)} aria-expanded={dateOpen}>
            <CalendarDays size={17} /><span>{labels[period]}</span><ChevronDown size={16} />
          </button>
          {dateOpen && <div className="date-filter-popover">
            {[
              ['today', 'Today'], ['yesterday', 'Yesterday'], ['thisMonth', 'This month'], ['lastMonth', 'Last month'], ['custom', 'Custom dates'],
            ].map(([value, label]) => <button key={value} className={period === value ? 'selected' : ''} onClick={() => { setPeriod(value); if (value !== 'custom') setDateOpen(false); }}>{label}</button>)}
            {period === 'custom' && <div className="date-filter-custom">
              <label>From<input type="date" max={custom.to} value={custom.from} onChange={(event) => setCustom((current) => ({ ...current, from: event.target.value }))} /></label>
              <label>To<input type="date" min={custom.from} max={currentDay} value={custom.to} onChange={(event) => setCustom((current) => ({ ...current, to: event.target.value }))} /></label>
              <button className="button primary" onClick={() => setDateOpen(false)} disabled={!custom.from || !custom.to || custom.from > custom.to}>Apply dates</button>
            </div>}
          </div>}
        </div>
        <span className="dashboard-range-label">{dateRangeLabel}</span>
      </div>
      {query.isError ? <ErrorState error={query.error} retry={query.refetch} /> : <>
        <div className="stats-grid clean-stats-grid">
          <article className="stat-card balance-card">
            <div className="stat-top"><span>Balance</span><span className="stat-icon balance"><Wallet size={20} /></span></div>
            {query.data ? <h2>{formatMoney(query.data.balanceMinor, user.currency)}</h2> : <Skeleton className="stat-skeleton" />}
            <div className="balance-bottom"><span><span className="balance-dot" /> {memberId ? 'Selected account balance' : 'Family balance'}</span></div>
            <div className="balance-orbit" />
          </article>
          <article className="stat-card">
            <div className="stat-top"><span>Cash in</span><span className="stat-icon in"><ArrowDownLeft size={20} /></span></div>
            {query.data ? <h2>{formatMoney(query.data.period.inMinor, user.currency)}</h2> : <Skeleton className="stat-skeleton" />}
            <span className="stat-detail">For the selected period</span>
          </article>
          <article className="stat-card">
            <div className="stat-top"><span>Cash out</span><span className="stat-icon out"><ArrowUpRight size={20} /></span></div>
            {query.data ? <h2>{formatMoney(query.data.period.outMinor, user.currency)}</h2> : <Skeleton className="stat-skeleton" />}
            <span className="stat-detail">For the selected period</span>
          </article>
        </div>
        <div className="charts-grid">
          <section className="panel cash-flow-panel">
            <div className="panel-heading"><div><h2>Cash flow</h2><p>Daily cash in and cash out.</p></div><div className="chart-legend"><span><i className="in" /> Cash in</span><span><i className="out" /> Cash out</span></div></div>
            {!query.data ? <Skeleton className="chart-skeleton" /> : query.data.series?.length ? <FlowChart data={query.data.series} currency={user.currency} id={chartId} /> : <EmptyState icon={TrendingUp} title="No entries in this period" message="Choose another date range or record a new entry." />}
          </section>
          <section className="panel member-overview-panel">
            <div className="panel-heading"><div><h2><Users size={18} /> Account summary</h2><p>Cash totals by account for this period.</p></div></div>
            {!query.data ? <Skeleton className="chart-skeleton" /> : query.data.members?.length ? <div className="member-summary-list">{query.data.members.map((account) => <div className="member-summary-row" key={account.id}><div><strong>{account.name}</strong><small>Balance: {formatMoney(account.balanceMinor, user.currency)}</small></div><div className="member-summary-values"><span className="amount-in">+{formatMoney(account.inMinor, user.currency)}</span><span className="amount-out">−{formatMoney(account.outMinor, user.currency)}</span></div></div>)}</div> : <EmptyState icon={Users} title="No accounts added" message="Add accounts in Settings to start tracking individual ledgers." />}
          </section>
        </div>
      </>}
    </div>
  );
}

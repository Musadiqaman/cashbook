import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { ArrowDownLeft, ArrowUpRight, Wallet, Users, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, queryString } from '../services/api.js';
import { formatMoney, today } from '../utils/format.js';
import { EmptyState, ErrorState, Skeleton } from '../components/UI.jsx';
import { MemberSelect } from '../components/MemberSelect.jsx';
import { DateRangeFilter } from '../components/DateRangeFilter.jsx';

function FlowChart({ data, currency, id, granularity = 'day' }) {
  const formatAxisDate = (value) => granularity === 'month'
    ? new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
    : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
  return (
    <div className="flow-chart" role="img" aria-label="Cash in and cash out across the selected period">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 15, right: 15, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`${id}-in`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-in)" stopOpacity={0.24} /><stop offset="100%" stopColor="var(--chart-in)" stopOpacity={0.01} /></linearGradient>
            <linearGradient id={`${id}-out`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-out)" stopOpacity={0.12} /><stop offset="100%" stopColor="var(--chart-out)" stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 5" />
          <XAxis dataKey="date" tickFormatter={formatAxisDate} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={42} dy={10} />
          <YAxis tickFormatter={(value) => formatMoney(value, currency, true)} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={66} />
          <Tooltip labelFormatter={formatAxisDate} formatter={(value, name) => [formatMoney(value, currency), name === 'inMinor' ? 'Cash in' : 'Cash out']} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--text)', boxShadow: 'var(--shadow)' }} />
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
  const [dateRange, setDateRange] = useState(() => ({ period: 'today', from: currentDay, to: currentDay }));
  const [memberId, setMemberId] = useState('');
  const range = {
    ...(dateRange.period === 'allTime' ? { allTime: 'true' } : { from: dateRange.from, to: dateRange.to }),
    ...(memberId ? { memberId } : {}),
  };
  const query = useQuery({
    queryKey: ['dashboard', user.id, range],
    queryFn: ({ signal }) => api(`/dashboard?${queryString(range)}`, { signal }),
  });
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
        <MemberSelect value={memberId} onChange={setMemberId} label="Account" includeArchived />
        <DateRangeFilter value={dateRange} onChange={setDateRange} timezone={user.timezone} maxDays={366} />
      </div>
      {query.isError ? <ErrorState error={query.error} retry={query.refetch} /> : <>
        <div className="stats-grid clean-stats-grid">
          <article className="stat-card balance-card">
            <div className="stat-top"><span>Balance</span><span className="stat-icon balance"><Wallet size={20} /></span></div>
            {query.data ? <h2>{formatMoney(query.data.balanceMinor, user.currency)}</h2> : <Skeleton className="stat-skeleton" />}
            <div className="balance-bottom"><span><span className="balance-dot" /> {memberId ? 'Selected account · selected period' : 'Family · selected period'}</span></div>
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
            <div className="panel-heading"><div><h2>Cash flow</h2><p>{query.data?.seriesGranularity === 'month' ? 'Monthly cash in and cash out.' : 'Daily cash in and cash out.'}</p></div><div className="chart-legend"><span><i className="in" /> Cash in</span><span><i className="out" /> Cash out</span></div></div>
            {!query.data ? <Skeleton className="chart-skeleton" /> : query.data.series?.length ? <FlowChart data={query.data.series} currency={user.currency} id={chartId} granularity={query.data.seriesGranularity} /> : <EmptyState icon={TrendingUp} title="No entries in this period" message="Choose another date range or record a new entry." />}
          </section>
          <section className="panel member-overview-panel">
            <div className="panel-heading"><div><h2><Users size={18} /> Account summary</h2><p>Cash totals by account for this period.</p></div></div>
            {!query.data ? <Skeleton className="chart-skeleton" /> : query.data.members?.length ? <div className="member-summary-list">{query.data.members.map((account) => <div className="member-summary-row" key={account.id}><div><strong>{account.name}</strong><small>{account.active === false ? 'Archived · ' : ''}Balance: {formatMoney(account.balanceMinor, user.currency)}</small></div><div className="member-summary-values"><span className="amount-in">+{formatMoney(account.inMinor, user.currency)}</span><span className="amount-out">−{formatMoney(account.outMinor, user.currency)}</span></div></div>)}</div> : <EmptyState icon={Users} title="No accounts added" message="Add accounts in Settings to start tracking individual ledgers." />}
          </section>
        </div>
      </>}
    </div>
  );
}

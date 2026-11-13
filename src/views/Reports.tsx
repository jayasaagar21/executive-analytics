import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell, Legend } from 'recharts';
import { Download, ArrowUpDown } from 'lucide-react';
import { Delta, Panel, PageHead, ax, tip, useFmt, CAT, Empty } from '../components/ui';
import { useData } from '../state/data';
import { pct } from '../lib/analytics';
import { exportRows } from '../lib/parser';
import { NoData, SampleBanner } from './Dashboard';
import type { Row } from '../lib/types';

type Tab = 'marketing' | 'website' | 'finance' | 'customers';

function Kpi({ label, value, delta, invert, note }: { label: string; value: string; delta?: number | null; invert?: boolean; note?: string }) {
  return <div className="card !p-4 grid gap-1"><span className="eyebrow">{label}</span><span className="text-[22px] font-semibold num tracking-[-0.02em] leading-tight">{value}</span>{delta !== undefined && <Delta v={delta} invert={invert} suffix="vs prior" />}{note && <span className="text-[11.5px] text-faint">{note}</span>}</div>;
}

function useSort<T>(rows: T[], init: keyof T) {
  const [key, setKey] = useState<keyof T>(init); const [dir, setDir] = useState<1 | -1>(-1);
  const sorted = useMemo(() => [...rows].sort((a, b) => { const x = a[key], y = b[key]; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir; }), [rows, key, dir]);
  const th = (k: keyof T, label: string, right = true) => <th className={right ? 'r' : ''}><button onClick={() => (k === key ? setDir(d => (d === 1 ? -1 : 1)) : (setKey(k), setDir(-1)))} className="inline-flex items-center gap-1">{label}<ArrowUpDown size={11} className={k === key ? 'text-accent' : 'opacity-40'} /></button></th>;
  return { sorted, th };
}

export function Reports({ anchor, onUpload }: { anchor?: string; onUpload: () => void }) {
  const { model: m, settings } = useData();
  const tabs = ([['marketing', 'Marketing', m.has.marketing], ['website', 'Website', m.has.web], ['finance', 'Finance', m.has.finance], ['customers', 'Customers', m.has.customers]] as [Tab, string, boolean][]);
  const firstAvail = tabs.find(t => t[2])?.[0] ?? 'marketing';
  const [tab, setTab] = useState<Tab>((anchor as Tab) || firstAvail);
  useEffect(() => { if (anchor) setTab(anchor as Tab); }, [anchor]);
  const per = settings.range === 365 ? '12 months' : `${settings.range} days`;
  const head = <PageHead eyebrow={`Reports · last ${per}`} title="Each source in detail" sub="Tables you can sort and export, with the charts that explain them."
    right={<div className="seg" role="tablist">{tabs.map(([id, label, has]) => <button key={id} role="tab" aria-pressed={tab === id} onClick={() => setTab(id)} className={has ? '' : 'opacity-50'}>{label}</button>)}</div>} />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;
  const missing = (what: string) => <div className="card"><Empty title={`No ${what} data`} body={`Upload a ${what} file to fill this report. The Documents page has a template with the expected columns.`} action={<button className="btn btn-primary" onClick={onUpload}>Upload</button>} /></div>;

  return <>
    {head}<SampleBanner onUpload={onUpload} />
    {tab === 'marketing' && (m.marketing ? <Marketing /> : missing('marketing'))}
    {tab === 'website' && (m.web ? <Website /> : missing('website'))}
    {tab === 'finance' && (m.finance ? <Finance /> : missing('invoice'))}
    {tab === 'customers' && (m.customers ? <Customers /> : missing('customer'))}
  </>;

}

function Marketing() {
  const { model: m, settings } = useData(); const f = useFmt();
  const mk = m.marketing!;
  const { sorted, th } = useSort(mk.campaigns, 'roi');
  return <>
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      <Kpi label="Spend" value={f.moneyC(mk.t.spend)} delta={mk.p.spend ? pct(mk.t.spend, mk.p.spend) : null} invert />
      <Kpi label="Revenue" value={f.moneyC(mk.t.revenue)} delta={mk.p.revenue ? pct(mk.t.revenue, mk.p.revenue) : null} note={mk.estimated ? `estimated at ${f.money(settings.avgOrderValue)}/conversion` : undefined} />
      <Kpi label="ROI" value={f.pct(mk.roi)} note={`previous ${f.pct(mk.prevRoi)}`} />
      <Kpi label="Conversions" value={f.n(mk.t.conversions)} delta={mk.p.conversions ? pct(mk.t.conversions, mk.p.conversions) : null} />
      <Kpi label="Cost per conversion" value={f.money(mk.t.conversions ? mk.t.spend / mk.t.conversions : 0)} delta={mk.p.conversions ? pct(mk.t.spend / mk.t.conversions, mk.p.spend / mk.p.conversions) : null} invert />
    </div>
    <Panel title="Campaign performance" sub={`${mk.campaigns.length} campaigns. Click a column to sort.`} right={<button className="btn !h-8" onClick={() => exportRows(mk.campaigns as unknown as Row[], 'campaign-performance')}><Download size={14} /> Export</button>}>
      <div className="scroll-x -mx-1"><table className="tbl"><thead><tr>{th('name', 'Campaign', false)}{th('platform', 'Channel', false)}{th('spend', 'Spend')}{th('revenue', 'Revenue')}{th('conversions', 'Conv.')}{th('ctr', 'CTR')}{th('cpa', 'CPA')}{th('roi', 'ROI')}</tr></thead>
        <tbody>{sorted.map(c => <tr key={c.name}><td className="font-medium">{c.name}</td><td className="text-muted">{c.platform}</td><td className="r">{f.money(c.spend)}</td><td className="r">{f.money(c.revenue)}</td><td className="r">{f.n(c.conversions)}</td><td className="r">{c.ctr.toFixed(2)}%</td><td className="r">{f.money(c.cpa)}</td>
          <td className="r"><span className={`chip ${c.roi >= settings.roiBenchmark ? 'chip-good' : c.roi < settings.roiBenchmark * 0.6 ? 'chip-bad' : 'chip-warn'}`}>{c.roi.toFixed(0)}%</span></td></tr>)}</tbody></table></div>
    </Panel>
    <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-5">
      <Panel title="Spend and revenue by channel" sub="Bars side by side: the gap is the return.">
        <div className="h-[260px] -ml-2"><ResponsiveContainer><BarChart data={mk.platforms} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="name" {...ax} /><YAxis {...ax} tickFormatter={v => f.moneyC(v)} width={56} />
          <Tooltip {...tip} formatter={(v: any, n: any) => [f.money(v), n]} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="spend" name="Spend" fill="var(--line-strong)" radius={[4, 4, 0, 0]} maxBarSize={28} /><Bar dataKey="revenue" name="Revenue" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart></ResponsiveContainer></div>
      </Panel>
      <Panel title="Where the budget went" sub="Share of spend by channel.">
        <div className="h-[260px] grid grid-cols-[1fr_auto] items-center gap-2">
          <ResponsiveContainer><PieChart><Pie data={mk.platforms} dataKey="spend" nameKey="name" innerRadius="58%" outerRadius="88%" paddingAngle={1.5} stroke="var(--surface)">{mk.platforms.map((_, i) => <Cell key={i} fill={CAT[i % CAT.length]} />)}</Pie><Tooltip {...tip} formatter={(v: any) => f.money(v)} /></PieChart></ResponsiveContainer>
          <ul className="grid gap-1.5 text-[12.5px] pr-1">{mk.platforms.map((p, i) => <li key={p.name} className="flex items-center gap-2"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: CAT[i % CAT.length] }} /><span className="w-20 truncate">{p.name}</span><span className="num text-muted">{(p.spend / mk.t.spend * 100).toFixed(0)}%</span></li>)}</ul>
        </div>
      </Panel>
    </div>
  </>;
}

function Website() {
  const { model: m } = useData(); const f = useFmt();
  const w = m.web!;
  const srcs = w.sources.slice(0, 6).map(s => s.name);
  const daily = w.daily.map(d => d); // totals per day
  const { sorted: pages, th } = useSort(w.pages, 'sessions');
  return <>
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      <Kpi label="Sessions" value={f.nC(w.t.sessions)} delta={w.p.sessions ? pct(w.t.sessions, w.p.sessions) : null} />
      <Kpi label="Users" value={f.nC(w.t.users)} delta={w.p.users ? pct(w.t.users, w.p.users) : null} />
      <Kpi label="Pageviews" value={f.nC(w.t.pageviews)} delta={w.p.pageviews ? pct(w.t.pageviews, w.p.pageviews) : null} />
      <Kpi label="Bounce rate" value={f.pct(w.t.bounce, 1)} delta={w.p.bounce ? pct(w.t.bounce, w.p.bounce) : null} invert />
      <Kpi label="Site conversions" value={f.n(w.t.conversions)} delta={w.p.conversions ? pct(w.t.conversions, w.p.conversions) : null} />
    </div>
    <Panel title="Daily sessions" sub={w.anomalies.length ? `Highlighted: ${w.anomalies.map(a => `${a.source} ${(a.change * 100).toFixed(0)}% in the last 5 days`).join(', ')}.` : 'All traffic sources combined.'}>
      <div className="h-[240px] -ml-2"><ResponsiveContainer><AreaChart data={daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs><linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity={0.3} /><stop offset="1" stopColor="var(--accent)" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" {...ax} tickFormatter={d => f.date(d).replace(/, \d{4}/, '')} minTickGap={40} /><YAxis {...ax} tickFormatter={v => f.nC(v)} width={48} />
        <Tooltip {...tip} labelFormatter={d => f.date(String(d))} formatter={(v: any) => f.n(v)} />
        <Area dataKey="sessions" name="Sessions" stroke="var(--accent)" strokeWidth={1.8} fill="url(#gs)" isAnimationActive={false} />
      </AreaChart></ResponsiveContainer></div>
    </Panel>
    <div className="grid lg:grid-cols-2 gap-5">
      <Panel title="Traffic sources" sub="Change compares with the previous period of the same length.">
        <div className="scroll-x -mx-1"><table className="tbl"><thead><tr><th>Source</th><th className="r">Sessions</th><th className="r">Change</th><th className="r">Bounce</th><th className="r">Conv. rate</th></tr></thead>
          <tbody>{w.sources.map((s, i) => <tr key={s.name}><td><span className="inline-flex items-center gap-2"><i className="w-2 h-2 rounded-full" style={{ background: CAT[srcs.indexOf(s.name) >= 0 ? i % CAT.length : 6] }} />{s.name}</span>{w.anomalies.some(a => a.source === s.name) && <span className="chip chip-bad ml-2">anomaly</span>}</td>
            <td className="r">{f.n(s.sessions)}</td><td className="r"><Delta v={s.prev.sessions ? pct(s.sessions, s.prev.sessions) : null} /></td><td className="r">{s.bounce.toFixed(1)}%</td><td className="r">{s.sessions ? (s.conversions / s.sessions * 100).toFixed(2) : '0'}%</td></tr>)}</tbody></table></div>
      </Panel>
      <Panel title="Landing pages" sub="Sort by conversions to find the pages that do the selling." right={<button className="btn !h-8" onClick={() => exportRows(w.pages.map(p => ({ page: p.name, sessions: p.sessions, bounce: +p.bounce.toFixed(1), conversions: p.conversions })), 'landing-pages')}><Download size={14} /> Export</button>}>
        <div className="scroll-x -mx-1"><table className="tbl"><thead><tr>{th('name', 'Page', false)}{th('sessions', 'Sessions')}{th('bounce', 'Bounce')}{th('duration', 'Avg time')}{th('conversions', 'Conv.')}</tr></thead>
          <tbody>{pages.slice(0, 12).map(p => <tr key={p.name}><td className="font-mono text-[12.5px]">{p.name}</td><td className="r">{f.n(p.sessions)}</td><td className="r">{p.bounce.toFixed(1)}%</td><td className="r">{Math.floor(p.duration / 60)}m {Math.round(p.duration % 60)}s</td><td className="r">{f.n(p.conversions)}</td></tr>)}</tbody></table></div>
      </Panel>
    </div>
  </>;
}

function Finance() {
  const { model: m } = useData(); const f = useFmt();
  const fn = m.finance!;
  return <>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <Kpi label="Invoiced in period" value={f.moneyC(fn.invoiced)} note={`${fn.count} invoices`} />
      <Kpi label="Collected" value={f.moneyC(fn.collected)} note={fn.invoiced ? `${(fn.collected / fn.invoiced * 100).toFixed(0)}% of invoiced` : undefined} />
      <Kpi label="Outstanding" value={f.moneyC(fn.outstanding)} note="all open invoices" />
      <Kpi label="Overdue" value={f.moneyC(fn.overdue)} note={`${fn.overdueList.length} invoices past due`} />
    </div>
    <div className="grid lg:grid-cols-2 gap-5">
      <Panel title="Receivables aging" sub="Open balances by how late they are. The right-hand bars are the cash at risk.">
        <div className="h-[230px] -ml-2"><ResponsiveContainer><BarChart data={fn.aging} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...ax} interval={0} tick={{ ...ax.tick, fontSize: 10.5 }} /><YAxis {...ax} tickFormatter={v => f.moneyC(v)} width={56} />
          <Tooltip {...tip} formatter={(v: any, _n: any, p: any) => [`${f.money(v)} · ${(p.payload as { count: number }).count} invoices`, 'Open']} />
          <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={48}>{fn.aging.map((_, i) => <Cell key={i} fill={['var(--accent)', 'var(--target)', 'var(--warn)', 'var(--c4)', 'var(--bad)'][i]} />)}</Bar>
        </BarChart></ResponsiveContainer></div>
      </Panel>
      <Panel title="Days to get paid" sub="Average days from invoice to payment, by month paid.">
        {fn.dtp.length < 2 ? <Empty title="Not enough payment dates" body="Add a Paid Date column to see how fast clients pay." /> :
          <div className="h-[230px] -ml-2"><ResponsiveContainer><LineChart data={fn.dtp} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="month" {...ax} interval="preserveStartEnd" /><YAxis {...ax} width={36} />
            <Tooltip {...tip} formatter={(v: any) => [`${v.toFixed(0)} days`, 'Days to pay']} />
            <Line dataKey="days" stroke="var(--accent)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
          </LineChart></ResponsiveContainer></div>}
      </Panel>
    </div>
    <div className="grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-5">
      <Panel title="Overdue invoices" sub="Oldest first: chase from the top." right={<button className="btn !h-8" onClick={() => exportRows(fn.overdueList, 'overdue-invoices')}><Download size={14} /> Export</button>}>
        {fn.overdueList.length === 0 ? <Empty title="Nothing overdue" body="Every open invoice is still within terms." /> :
          <div className="scroll-x -mx-1"><table className="tbl"><thead><tr><th>Invoice</th><th>Client</th><th className="r">Amount</th><th className="r">Due</th><th className="r">Days late</th></tr></thead>
            <tbody>{fn.overdueList.slice(0, 12).map(r => <tr key={String(r.invoiceNumber) + r.client}><td className="font-mono text-[12.5px]">{r.invoiceNumber}</td><td>{r.client}</td><td className="r">{f.money(Number(r.amount))}</td><td className="r">{f.date(String(r.dueDate ?? ''))}</td>
              <td className="r"><span className={`chip ${Number(r.daysOutstanding) > 60 ? 'chip-bad' : 'chip-warn'}`}>{r.daysOutstanding}</span></td></tr>)}</tbody></table></div>}
      </Panel>
      <Panel title="Clients" sub="Largest relationships and what they owe.">
        <div className="scroll-x -mx-1"><table className="tbl"><thead><tr><th>Client</th><th className="r">Invoiced</th><th className="r">Overdue</th></tr></thead>
          <tbody>{fn.clients.slice(0, 10).map(c => <tr key={c.name}><td>{c.name}</td><td className="r">{f.moneyC(c.invoiced)}</td><td className={`r ${c.overdue ? 'text-bad font-medium' : 'text-faint'}`}>{c.overdue ? f.moneyC(c.overdue) : '–'}</td></tr>)}</tbody></table></div>
      </Panel>
    </div>
  </>;
}

function Customers() {
  const { model: m } = useData(); const f = useFmt();
  const c = m.customers!;
  return <>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <Kpi label="Customers" value={f.n(c.total)} />
      <Kpi label="Active" value={f.n(c.active)} note={`${(c.active / c.total * 100).toFixed(0)}% of all`} />
      <Kpi label="Churn rate" value={f.pct(c.churnRate * 100)} />
      <Kpi label="Avg lifetime value" value={f.moneyC(c.ltv)} />
    </div>
    <Panel title="Segments" sub="Who the revenue comes from and who is leaving.">
      <div className="scroll-x -mx-1"><table className="tbl"><thead><tr><th>Segment</th><th className="r">Customers</th><th className="r">Revenue</th><th className="r">Avg LTV</th><th className="r">Churned</th><th style={{ width: '24%' }}>Churn rate</th></tr></thead>
        <tbody>{c.segments.map(s => <tr key={s.name}><td className="font-medium">{s.name}</td><td className="r">{f.n(s.count)}</td><td className="r">{f.moneyC(s.revenue)}</td><td className="r">{f.moneyC(s.ltv)}</td><td className="r">{f.n(s.churned)}</td>
          <td><div className="flex items-center gap-2"><div className="flex-1 h-1.5 rounded bg-sunken"><div className="h-full rounded" style={{ width: `${s.churnRate * 100}%`, background: s.churnRate > c.churnRate * 1.15 ? 'var(--bad)' : 'var(--accent)' }} /></div><span className="num text-[12.5px] w-10 text-right">{(s.churnRate * 100).toFixed(0)}%</span></div></td></tr>)}</tbody></table></div>
    </Panel>
  </>;
}

import { Bar, CartesianGrid, ComposedChart, Line, Area, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import { ArrowRight, Sparkles, UploadCloud, FlaskConical } from 'lucide-react';
import { Delta, Empty, Panel, Spark, PageHead, ax, tip, useFmt } from '../components/ui';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { pct } from '../lib/analytics';
import type { View } from '../components/Layout';

export function SampleBanner({ onUpload }: { onUpload: () => void }) {
  const { model, removeSample } = useData();
  if (!model.sampleOnly) return null;
  return <div className="rounded-xl border border-[color:var(--target)]/40 bg-target-soft px-4 py-3 flex items-center gap-3 flex-wrap text-[13px]">
    <FlaskConical size={17} className="text-[color:var(--target)]" />
    <span className="flex-1 min-w-[220px]">You're looking at the <b>sample workspace</b>. Every number below is computed from eight generated files, the same way your own uploads will be.</span>
    <button className="btn !h-8" onClick={onUpload}>Upload my files</button>
    <button className="btn btn-ghost !h-8" onClick={removeSample}>Remove sample</button>
  </div>;
}

export function NoData({ onUpload }: { onUpload: () => void }) {
  const { loadSample } = useData();
  const { user } = useAuth();
  return <div className="card"><Empty icon={<UploadCloud size={20} />} title="No data yet" body="Upload a marketing, website, invoice or customer spreadsheet and every screen fills in from it. Or explore with the sample workspace first."
    action={<div className="flex gap-2 justify-center flex-wrap">{user?.role !== 'Executive' && <button className="btn btn-primary" onClick={onUpload}><UploadCloud size={15} /> Upload a file</button>}<button className="btn" onClick={loadSample}><FlaskConical size={15} /> Load sample workspace</button></div>} /></div>;
}

export function Dashboard({ go, onUpload }: { go: (v: View, a?: string) => void; onUpload: () => void }) {
  const { model: m, settings, dismissed } = useData();
  const { user } = useAuth();
  const f = useFmt();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = (user?.fullName || '').split(' ')[0];
  const head = <PageHead eyebrow={`Overview · last ${settings.range === 365 ? '12 months' : settings.range + ' days'} to ${f.date(m.asOf)}`} title={`${greet}${first ? ', ' + first : ''}.`} />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;

  const mk = m.marketing, web = m.web, fin = m.finance, cus = m.customers;
  const kpis: { label: string; value: string; delta: number | null; invert?: boolean; spark?: number[]; note?: string; go: [View, string?] }[] = [];
  if (m.revenueSource !== 'none') kpis.push({ label: m.revenueSource === 'invoices' ? 'Revenue invoiced' : 'Campaign revenue', value: f.moneyC(m.revenueKpi.cur), delta: m.revenueKpi.prev ? pct(m.revenueKpi.cur, m.revenueKpi.prev) : null, spark: m.revenueMonthly.filter(x => !isNaN(x.revenue)).map(x => x.revenue), go: ['analytics', 'forecast'] });
  if (mk) kpis.push({ label: 'Marketing ROI', value: f.pct(mk.roi), delta: mk.p.spend ? (mk.roi - mk.prevRoi) / Math.max(1, Math.abs(mk.prevRoi)) : null, spark: mk.daily.slice(-30).map(d => d.spend ? (d.revenue - d.spend) / d.spend : 0), note: `on ${f.moneyC(mk.t.spend)} spend`, go: ['analytics', 'roi'] });
  if (mk) kpis.push({ label: 'Conversions', value: f.nC(mk.t.conversions), delta: mk.p.conversions ? pct(mk.t.conversions, mk.p.conversions) : null, spark: mk.daily.slice(-30).map(d => d.conversions), note: `${f.money(mk.t.conversions ? mk.t.spend / mk.t.conversions : 0)} each`, go: ['reports', 'marketing'] });
  if (web) kpis.push({ label: 'Site sessions', value: f.nC(web.t.sessions), delta: web.p.sessions ? pct(web.t.sessions, web.p.sessions) : null, spark: web.daily.slice(-30).map(d => d.sessions), note: `${web.t.bounce.toFixed(0)}% bounce`, go: ['reports', 'website'] });
  if (fin) kpis.push({ label: 'Overdue invoices', value: f.moneyC(fin.overdue), delta: null, invert: true, note: `${fin.overdueList.length} invoices · ${f.moneyC(fin.outstanding)} open`, go: ['reports', 'finance'] });
  if (cus) kpis.push({ label: 'Customer churn', value: f.pct(cus.churnRate * 100), delta: null, note: `${f.n(cus.active)} active of ${f.n(cus.total)}`, go: ['analytics', 'growth'] });

  const attention = m.insights.filter(i => !dismissed.includes(i.id)).slice(0, 4);
  const rev = m.revenueMonthly;
  const sevTone = { critical: 'bg-bad', warning: 'bg-warn', info: 'bg-info', success: 'bg-good' } as const;

  return <>
    {head}
    <SampleBanner onUpload={onUpload} />
    <section className="grid gap-3">
      <p className="display text-[26px] leading-[1.25] max-w-[60ch] text-ink">{m.headline}</p>
    </section>

    <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      {kpis.slice(0, 6).map(k => <button key={k.label} onClick={() => go(...k.go)} className="card !p-4 text-left grid gap-1.5 hover:border-line-strong transition-colors content-start">
        <span className="eyebrow">{k.label}</span>
        <span className="text-[26px] font-semibold tracking-[-0.02em] num leading-none">{k.value}</span>
        <div className="flex items-end justify-between gap-2 min-h-[30px]">
          <div className="grid">{k.delta !== null && <Delta v={k.delta} invert={k.invert} />}{k.note && <span className="text-[11.5px] text-faint">{k.note}</span>}</div>
          {k.spark && <Spark data={k.spark} w={64} h={26} />}
        </div>
      </button>)}
    </section>

    <div className="grid xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-5">
      <Panel title="Revenue against target" sub={`${m.revenueSource === 'invoices' ? 'Invoiced' : 'Campaign'} revenue by month, ${f.money(settings.monthlyTarget)} target${m.forecast ? ', with a 4-month trend forecast' : ''}.`}
        right={<button className="btn btn-ghost !h-8 text-[12.5px]" onClick={() => go('analytics', 'forecast')}>Forecast <ArrowRight size={14} /></button>}>
        <div className="h-[280px] -ml-2">
          <ResponsiveContainer>
            <ComposedChart data={rev} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="month" {...ax} interval={0} tick={{ ...ax.tick, fontSize: 10.5 }} />
              <YAxis {...ax} tickFormatter={v => f.moneyC(v)} width={56} />
              <Tooltip {...tip} formatter={(v: any, n: any) => [isNaN(v) ? '–' : f.money(v), n]} />
              <Area dataKey={(d: { lo?: number; hi?: number }) => (d.lo !== undefined ? [d.lo, d.hi] : null)} name="Forecast range" fill="var(--target)" fillOpacity={0.12} stroke="none" isAnimationActive={false} />
              <Bar dataKey="revenue" name="Revenue" radius={[4, 4, 0, 0]} maxBarSize={34}>
                {rev.map(d => <Cell key={d.key} fill={d.revenue >= d.target ? 'var(--accent)' : 'var(--line-strong)'} fillOpacity={d.partial ? 0.45 : 1} />)}
              </Bar>
              <Line dataKey="forecast" name="Forecast" stroke="var(--target)" strokeDasharray="5 4" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              <ReferenceLine y={settings.monthlyTarget} stroke="var(--target)" strokeWidth={1.5} label={{ value: 'Target', position: 'insideTopLeft', fill: 'var(--target)', fontSize: 11 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[12px] text-faint">Teal bars met the target; grey bars missed it. The faded bar is this month so far.</p>
      </Panel>

      <Panel title="Needs attention" sub="Generated from your data, most urgent first." right={<button className="btn btn-ghost !h-8 text-[12.5px]" onClick={() => go('insights')}>All insights <ArrowRight size={14} /></button>}>
        {attention.length === 0 ? <Empty icon={<Sparkles size={18} />} title="Nothing urgent" body="No anomalies or risks in this period." /> :
          <ul className="grid gap-1 -mx-2">{attention.map(i => <li key={i.id}><button onClick={() => go(i.view as View, i.view === 'reports' ? (i.source === 'Invoices' ? 'finance' : i.source === 'Website analytics' ? 'website' : 'marketing') : undefined)} className="w-full text-left rounded-lg px-2 py-2.5 hover:bg-sunken flex gap-3">
            <span className={`w-1 rounded-full shrink-0 ${sevTone[i.severity]}`} />
            <span className="grid gap-0.5 min-w-0"><span className="font-medium text-[13.5px] leading-snug">{i.title}</span><span className="text-[12.5px] text-muted leading-snug line-clamp-2">{i.action}</span></span>
          </button></li>)}</ul>}
      </Panel>
    </div>

    <div className="grid lg:grid-cols-2 gap-5">
      {m.funnel.length >= 2 && <Panel title="Conversion journey" sub="Where attention turns into customers, and where it leaks.">
        <div className="grid gap-2.5">
          {m.funnel.map((s, i) => { const w = Math.max(6, Math.log10(Math.max(1, s.value)) / Math.log10(Math.max(10, m.funnel[0].value)) * 100);
            return <div key={s.stage} className="grid gap-1">
              {i > 0 && <div className="text-[11.5px] text-faint pl-1 flex items-center gap-1.5"><span className="inline-block w-px h-3 bg-line-strong" />{(s.rate * 100).toFixed(s.rate < 0.1 ? 2 : 1)}% continue · {f.nC(m.funnel[i - 1].value - s.value)} drop off</div>}
              <div className="flex items-center gap-3"><div className="h-9 rounded-md flex items-center px-3 text-[12.5px] font-semibold text-accent-ink" style={{ width: `${w}%`, background: `color-mix(in srgb, var(--accent) ${100 - i * 18}%, var(--target))` }}>{f.nC(s.value)}</div><span className="text-[13px] text-muted whitespace-nowrap">{s.stage}</span></div>
            </div>; })}
          <p className="text-[12px] text-faint">Bar widths use a log scale so every stage stays readable.</p>
        </div>
      </Panel>}

      {mk && <Panel title="Return by channel" sub={`ROI against your ${settings.roiBenchmark}% benchmark.`} right={<button className="btn btn-ghost !h-8 text-[12.5px]" onClick={() => go('analytics', 'roi')}>ROI detail <ArrowRight size={14} /></button>}>
        <div className="grid gap-3">
          {[...mk.platforms].sort((a, b) => b.roi - a.roi).map(p => { const max = Math.max(settings.roiBenchmark * 1.6, ...mk.platforms.map(x => x.roi)); const above = p.roi >= settings.roiBenchmark;
            return <div key={p.name} className="grid grid-cols-[92px_minmax(0,1fr)_64px] items-center gap-3 text-[13px]">
              <span className="truncate">{p.name}</span>
              <div className="relative h-6 rounded bg-sunken">
                <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.max(1, (Math.max(0, p.roi) / max) * 100)}%`, background: above ? 'var(--accent)' : 'var(--line-strong)' }} />
                <div className="absolute inset-y-[-3px] w-0.5 bg-[color:var(--target)]" style={{ left: `${(settings.roiBenchmark / max) * 100}%` }} title={`Benchmark ${settings.roiBenchmark}%`} />
              </div>
              <span className={`num text-right font-semibold ${above ? 'text-ink' : 'text-muted'}`}>{p.roi.toFixed(0)}%</span>
            </div>; })}
          <p className="text-[12px] text-faint flex items-center gap-1.5"><span className="inline-block w-0.5 h-3 bg-[color:var(--target)]" /> benchmark · grey bars are below it</p>
        </div>
      </Panel>}
    </div>

    {mk && <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-5">
      <Panel title="Weekly rhythm" sub="Average spend per weekday, and what a conversion costs.">
        <div className="h-[220px] -ml-2"><ResponsiveContainer>
          <ComposedChart data={mk.weekday} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="day" {...ax} /><YAxis yAxisId="s" {...ax} tickFormatter={v => f.moneyC(v)} width={52} /><YAxis yAxisId="c" orientation="right" {...ax} tickFormatter={v => f.sym + Math.round(v)} width={40} />
            <Tooltip {...tip} formatter={(v: any, n: any) => [f.money(v), n]} />
            <Bar yAxisId="s" dataKey="spend" name="Avg spend / day" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={36} />
            <Line yAxisId="c" dataKey="cpa" name="Cost per conversion" stroke="var(--target)" strokeWidth={2} dot={{ r: 3, fill: 'var(--target)' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer></div>
        {mk.weekendCpa < mk.weekdayCpa && <p className="text-[12.5px] text-muted">Weekend conversions cost <b className="text-ink">{f.money(mk.weekendCpa)}</b> against <b className="text-ink">{f.money(mk.weekdayCpa)}</b> on weekdays, while spend drops at the weekend.</p>}
      </Panel>
      <Panel title="Top campaigns" sub="Ranked by return on spend in this period." right={<button className="btn btn-ghost !h-8 text-[12.5px]" onClick={() => go('reports', 'marketing')}>All campaigns <ArrowRight size={14} /></button>}>
        <div className="scroll-x -mx-1"><table className="tbl"><thead><tr><th>Campaign</th><th className="r">Spend</th><th className="r">Revenue</th><th style={{ width: '32%' }}>ROI</th></tr></thead>
          <tbody>{mk.campaigns.slice(0, 6).map(c => { const max = Math.max(...mk.campaigns.map(x => x.roi)); return <tr key={c.name}><td><span className="font-medium">{c.name}</span><br /><span className="text-[11.5px] text-faint">{c.platform}</span></td><td className="r">{f.moneyC(c.spend)}</td><td className="r">{f.moneyC(c.revenue)}</td>
            <td><div className="flex items-center gap-2"><div className="flex-1 h-1.5 rounded bg-sunken"><div className="h-full rounded bg-accent" style={{ width: `${Math.max(2, (c.roi / max) * 100)}%` }} /></div><span className="num text-[12.5px] w-11 text-right font-semibold">{c.roi.toFixed(0)}%</span></div></td></tr>; })}</tbody></table></div>
      </Panel>
    </div>}
  </>;
}

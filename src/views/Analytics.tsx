import { useEffect } from 'react';
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Area, Legend, Cell, BarChart } from 'recharts';
import { Empty, Panel, PageHead, ax, tip, useFmt, CAT } from '../components/ui';
import { useData } from '../state/data';
import { NoData, SampleBanner } from './Dashboard';

export function Analytics({ anchor, onUpload }: { anchor?: string; onUpload: () => void }) {
  const { model: m, settings } = useData();
  const f = useFmt();
  useEffect(() => { if (anchor) document.getElementById('sec-' + anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [anchor]);
  const head = <PageHead eyebrow="Analytics" title="Why the numbers move" sub="Three questions in order: are we growing, is the money working, and where is this heading." />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;
  const mk = m.marketing, cus = m.customers;
  const segColors = CAT;
  const curve = cus ? [0, 1, 2, 3, 4, 5, 6].map(k => ({ month: k === 0 ? 'Start' : `M${k}`, ...Object.fromEntries(cus.segments.map(s => [s.name, s.curve[k]])) })) : [];
  const futureMonths = m.revenueMonthly.filter(x => isNaN(x.revenue));
  const monthsToTarget = m.forecast && m.forecast.slope > 0 ? Math.max(0, Math.ceil((settings.monthlyTarget - m.forecast.next) / m.forecast.slope) + 1) : null;

  return <>
    {head}<SampleBanner onUpload={onUpload} />
    <nav className="flex gap-2 flex-wrap text-[13px]" aria-label="Sections">{[['growth', '1 · Growth & retention'], ['roi', '2 · Return on spend'], ['forecast', '3 · Forecast']].map(([id, l]) => <a key={id} href={`#analytics`} onClick={e => { e.preventDefault(); document.getElementById('sec-' + id)?.scrollIntoView({ behavior: 'smooth' }); }} className="chip !h-7 !px-3 hover:text-ink">{l}</a>)}</nav>

    {/* 1 ─ growth & retention */}
    <section id="sec-growth" className="grid gap-5 scroll-mt-20">
      <h2 className="display text-[24px]">Are we growing?</h2>
      {!cus ? <div className="card"><Empty title="Upload customer data" body="A customer file with first and last purchase dates unlocks acquisition, churn and cohort retention." action={<button className="btn btn-primary" onClick={onUpload}>Upload</button>} /></div> :
        <div className="grid lg:grid-cols-2 gap-5">
          <Panel title="Customers won and lost" sub="New customers by first purchase month against churned customers by last purchase month. The line is net growth.">
            <div className="h-[260px] -ml-2"><ResponsiveContainer><ComposedChart data={cus.flow} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="month" {...ax} interval="preserveStartEnd" /><YAxis {...ax} width={36} />
              <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="acquired" name="Acquired" fill="var(--accent)" radius={[3, 3, 0, 0]} maxBarSize={18} />
              <Bar dataKey="churned" name="Churned" fill="var(--c4)" radius={[3, 3, 0, 0]} maxBarSize={18} />
              <Line dataKey="net" name="Net growth" stroke="var(--target)" strokeWidth={2} dot={false} isAnimationActive={false} />
              <ReferenceLine y={0} stroke="var(--line-strong)" />
            </ComposedChart></ResponsiveContainer></div>
          </Panel>
          <Panel title="Retention curves by segment" sub="Share of customers still active N months after their first purchase.">
            <div className="h-[260px] -ml-2"><ResponsiveContainer><LineChart data={curve} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="month" {...ax} /><YAxis {...ax} domain={[50, 100]} tickFormatter={v => v + '%'} width={40} />
              <Tooltip {...tip} formatter={(v: any) => (v === null ? '–' : v + '%')} /><Legend wrapperStyle={{ fontSize: 12 }} />
              {cus.segments.map((s, i) => <Line key={s.name} dataKey={s.name} stroke={segColors[i % segColors.length]} strokeWidth={2} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />)}
            </LineChart></ResponsiveContainer></div>
          </Panel>
        </div>}
    </section>

    {/* 2 ─ ROI */}
    <section id="sec-roi" className="grid gap-5 scroll-mt-20">
      <h2 className="display text-[24px]">Is the money working?</h2>
      {!mk ? <div className="card"><Empty title="Upload campaign data" body="A marketing file with spend and conversions unlocks ROI by channel, the spend–revenue map and the efficiency matrix." action={<button className="btn btn-primary" onClick={onUpload}>Upload</button>} /></div> : <>
        <div className="grid lg:grid-cols-2 gap-5">
          <Panel title="ROI by channel" sub={`Bars above the ${settings.roiBenchmark}% line beat your benchmark.`}>
            <div className="h-[260px] -ml-2"><ResponsiveContainer><BarChart data={[...mk.platforms].sort((a, b) => b.roi - a.roi)} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke="var(--line)" /><XAxis type="number" {...ax} tickFormatter={v => v + '%'} /><YAxis type="category" dataKey="name" {...ax} width={76} />
              <Tooltip {...tip} formatter={(v: any) => [v.toFixed(0) + '%', 'ROI']} />
              <ReferenceLine x={settings.roiBenchmark} stroke="var(--target)" strokeDasharray="4 3" label={{ value: 'benchmark', position: 'top', fill: 'var(--target)', fontSize: 11 }} />
              <Bar dataKey="roi" radius={[0, 4, 4, 0]} maxBarSize={20}>{[...mk.platforms].sort((a, b) => b.roi - a.roi).map(p => <Cell key={p.name} fill={p.roi >= settings.roiBenchmark ? 'var(--accent)' : 'var(--line-strong)'} />)}</Bar>
            </BarChart></ResponsiveContainer></div>
          </Panel>
          <Panel title="Spend against revenue" sub="Each dot is a campaign, sized by conversions. Above the diagonal means it made back more than it cost.">
            <div className="h-[260px] -ml-2"><ResponsiveContainer><ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--line)" /><XAxis type="number" dataKey="spend" name="Spend" {...ax} tickFormatter={v => f.moneyC(v)} /><YAxis type="number" dataKey="revenue" name="Revenue" {...ax} tickFormatter={v => f.moneyC(v)} width={56} />
              <ZAxis type="number" dataKey="conversions" range={[40, 420]} />
              <ReferenceLine segment={[{ x: 0, y: 0 }, { x: Math.max(...mk.campaigns.map(c => c.spend)), y: Math.max(...mk.campaigns.map(c => c.spend)) }]} stroke="var(--line-strong)" strokeDasharray="4 3" />
              <Tooltip {...tip} cursor={{ strokeDasharray: '3 3' }} content={({ payload }) => { const c = payload?.[0]?.payload as typeof mk.campaigns[number] | undefined; return c ? <div style={tip.contentStyle}><b>{c.name}</b><br />{c.platform} · ROI {c.roi.toFixed(0)}%<br />Spend {f.money(c.spend)} · Revenue {f.money(c.revenue)}</div> : null; }} />
              <Scatter data={mk.campaigns} isAnimationActive={false}>{mk.campaigns.map(c => <Cell key={c.name} fill={CAT[mk.platforms.findIndex(p => p.name === c.platform) % CAT.length]} fillOpacity={0.75} />)}</Scatter>
            </ScatterChart></ResponsiveContainer></div>
          </Panel>
        </div>
        <Panel title="Channel efficiency matrix" sub="Each cell is scored against the best channel on that measure: darker is better. CPA is scored low-is-good.">
          <div className="scroll-x"><table className="w-full border-separate border-spacing-1 text-[12.5px] min-w-[520px]"><thead><tr><th className="text-left eyebrow font-semibold pb-1">Channel</th>{mk.matrix[0]?.cells.map(c => <th key={c.label} className="eyebrow font-semibold pb-1">{c.label}</th>)}</tr></thead>
            <tbody>{mk.matrix.map(r => <tr key={r.platform}><td className="pr-3 font-medium whitespace-nowrap">{r.platform}</td>{r.cells.map(c => <td key={c.label} className="rounded-md text-center num h-10 font-medium" style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(8 + c.score * 72)}%, var(--surface))`, color: c.score > 0.55 ? 'var(--accent-ink)' : 'var(--ink)' }}>
              {c.label === 'CPA' ? f.money(c.value) : c.label === 'ROI' ? c.value.toFixed(0) + '%' : c.value.toFixed(2) + '%'}</td>)}</tr>)}</tbody></table></div>
        </Panel>
      </>}
    </section>

    {/* 3 ─ forecast */}
    <section id="sec-forecast" className="grid gap-5 scroll-mt-20">
      <h2 className="display text-[24px]">Where is this heading?</h2>
      {!m.forecast ? <div className="card"><Empty title="Not enough history yet" body="The forecast needs at least four months of invoices or campaign revenue." /></div> : <>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="card !p-4 grid gap-1"><span className="eyebrow">Next month, on trend</span><span className="text-[24px] font-semibold num">{f.moneyC(m.forecast.next)}</span><span className={`text-[12px] ${m.forecast.next >= settings.monthlyTarget ? 'text-good' : 'text-warn'}`}>{m.forecast.next >= settings.monthlyTarget ? 'above' : 'below'} the {f.moneyC(settings.monthlyTarget)} target</span></div>
          <div className="card !p-4 grid gap-1"><span className="eyebrow">Trend</span><span className="text-[24px] font-semibold num">{m.forecast.slope >= 0 ? '+' : ''}{f.moneyC(m.forecast.slope)}<span className="text-[14px] text-muted font-normal"> / month</span></span><span className="text-[12px] text-faint">{(m.forecast.growth * 100).toFixed(1)}% a month, least-squares fit</span></div>
          <div className="card !p-4 grid gap-1"><span className="eyebrow">Reaching target</span><span className="text-[24px] font-semibold">{m.forecast.next >= settings.monthlyTarget ? 'On course' : monthsToTarget === null ? 'Not on trend' : `In ~${monthsToTarget} months`}</span><span className="text-[12px] text-faint">if the current trend holds</span></div>
        </div>
        <Panel title="Revenue with forecast" sub="Solid: actual. Hollow dot: this month so far. Dashed: trend forecast with a 90% range that widens with distance.">
          <div className="h-[300px] -ml-2"><ResponsiveContainer><ComposedChart data={m.revenueMonthly.map(x => ({ ...x, actual: isNaN(x.revenue) || x.partial ? null : x.revenue, mtd: x.partial ? x.revenue : null, band: x.lo !== undefined ? [x.lo, x.hi] : null }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="month" {...ax} interval={0} tick={{ ...ax.tick, fontSize: 10.5 }} /><YAxis {...ax} tickFormatter={v => f.moneyC(v)} width={56} />
            <Tooltip {...tip} formatter={(v: any, n: any) => [Array.isArray(v) ? `${f.money(v[0])} – ${f.money(v[1])}` : v === null ? '–' : f.money(v), n]} />
            <Area dataKey="band" name="Range" fill="var(--target)" fillOpacity={0.14} stroke="none" isAnimationActive={false} />
            <Line dataKey="actual" name="Actual" stroke="var(--accent)" strokeWidth={2.2} dot={{ r: 3 }} isAnimationActive={false} />
            <Line dataKey="mtd" name="Month to date" stroke="none" dot={{ r: 4, fill: 'var(--surface)', stroke: 'var(--accent)', strokeWidth: 2 }} isAnimationActive={false} />
            <Line dataKey="forecast" name="Forecast" stroke="var(--target)" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls isAnimationActive={false} />
            <ReferenceLine y={settings.monthlyTarget} stroke="var(--target)" strokeOpacity={0.6} label={{ value: 'Target', position: 'insideTopLeft', fill: 'var(--target)', fontSize: 11 }} />
          </ComposedChart></ResponsiveContainer></div>
          <p className="text-[12px] text-faint">Forecast months: {futureMonths.map(x => `${x.month} ${f.moneyC(x.forecast ?? 0)}`).join(' · ')}. A straight-line trend ignores seasonality, so treat it as a direction, not a promise.</p>
        </Panel>
      </>}
    </section>
  </>;
}

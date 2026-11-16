import { CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Network, Download, Plug, ScanSearch, Shuffle, Link2, Sigma, BarChart3, Lightbulb, MessageSquareText, Users, ArrowRight } from 'lucide-react';
import { Empty, Panel, PageHead, ax, tip, useFmt } from '../components/ui';
import { DataChecks } from '../components/DataChecks';
import { useData } from '../state/data';
import { NoData, SampleBanner } from './Dashboard';
import type { View } from '../components/Layout';
import { schemaSql, type Relation, type SourceProfile } from '../lib/relations';
import type { DocumentType } from '../lib/types';
import { saveFile } from '../lib/claude';

const POS: Partial<Record<DocumentType, [number, number]>> = {
  'marketing-online': [20, 20], 'organic-social': [20, 330], 'website-analytics': [420, 120], 'search-console': [820, 20], 'customer-data': [820, 300], 'financial-invoices': [420, 430],
};
const W = 270, HEAD = 46, ROW = 19;
const KEYS = new Set(['campaign', 'platform', 'source', 'page', 'client', 'name', 'date', 'query']);
const METHOD: Record<Relation['method'], string> = { exact: 'Exact value match', normalised: 'Normalised name match', channel: 'Channel mapping' };
const short = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function DataModel({ go, onUpload }: { go: (v: View, a?: string) => void; onUpload: () => void }) {
  const { model: m } = useData();
  const f = useFmt();
  const dm = m.data;
  const head = <PageHead eyebrow="Data model" title="How your sources connect" sub="Every upload is profiled, mapped to one vocabulary, and related to the others by the values they share. The same model feeds every chart, insight and answer."
    right={dm.sources.length > 0 && <button className="btn" onClick={() => saveFile('executive-analytics-schema.sql', new Blob([schemaSql(dm)], { type: 'text/plain' }))} id="export-sql"><Download size={15} /> Export schema (SQL)</button>} />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;

  const insightsN = m.insights.length;
  const steps: { icon: typeof Plug; title: string; value: string; detail: string; like: string; to?: View }[] = [
    { icon: Plug, title: 'Connect', value: `${dm.sources.length} sources`, detail: `${f.n(dm.totals.rows)} rows from ${m.sources.length} files`, like: 'Power BI · Get data', to: 'documents' },
    { icon: ScanSearch, title: 'Profile', value: `${dm.totals.fields} fields`, detail: 'typed as text, number or date; grain and date range read', like: 'Power Query · column profile' },
    { icon: Shuffle, title: 'Harmonise', value: `${m.campaign?.channels.length ?? 0} channel groups`, detail: '“Cost”, “Amount spent” → spend; sources → GA4 channel groups', like: 'Funnel / Improvado · data model' },
    { icon: Link2, title: 'Relate', value: `${dm.relations.length} relationships`, detail: dm.calendar ? `plus a shared calendar of ${dm.calendar.days} days` : 'by shared values', like: 'Power BI model view · Tableau relationships' },
    { icon: Sigma, title: 'Measure', value: 'ROAS · CPA · conv.', detail: 'defined once, used everywhere', like: 'Looker · semantic layer' },
    { icon: BarChart3, title: 'Visualise', value: 'Campaign report', detail: 'channel scorecard, journeys, trends', like: 'Power BI · reports', to: 'campaign' },
    { icon: Lightbulb, title: 'Explain', value: `${insightsN} insights`, detail: 'drivers, detractors, anomalies and their causes', like: 'Tableau Pulse · Power BI key influencers', to: 'insights' },
    { icon: MessageSquareText, title: 'Answer', value: 'Ask anything', detail: 'plain-English questions over the same model', like: 'Power BI Q&A', to: 'assistant' },
  ];

  const srcBy = new Map(dm.sources.map(s => [s.type, s]));
  const box = (s: SourceProfile) => { const p = POS[s.type] ?? [20, 20]; const fields = s.fields.slice(0, 8); return { x: p[0], y: p[1], h: HEAD + fields.length * ROW + 12, fields }; };
  const fieldY = (s: SourceProfile, field: string) => { const b = box(s); const i = b.fields.findIndex(x => x.key === field); return b.y + HEAD + (i < 0 ? 0 : i) * ROW + 10; };
  const edges = dm.relations.map(r => { const A = srcBy.get(r.a.type)!, B = srcBy.get(r.b.type)!; const ba = box(A), bb = box(B);
    const leftToRight = ba.x <= bb.x; const x1 = leftToRight ? ba.x + W : ba.x, x2 = leftToRight ? bb.x : bb.x + W;
    const y1 = fieldY(A, r.a.field), y2 = fieldY(B, r.b.field);
    const same = ba.x === bb.x; const cx = same ? ba.x + W + 70 : (x1 + x2) / 2;
    const d = same ? `M${ba.x + W},${y1} C${cx},${y1} ${cx},${y2} ${bb.x + W},${y2}` : `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`;
    return { r, d, lx: same ? cx - 6 : cx, ly: (y1 + y2) / 2 }; });
  const maxY = Math.max(600, ...dm.sources.map(s => box(s).y + box(s).h)) + 90;

  return <>
    {head}<SampleBanner onUpload={onUpload} />
    <section className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2.5" id="pipeline" aria-label="Pipeline">
      {steps.map((st, i) => { const I = st.icon; return <button key={st.title} onClick={() => st.to && go(st.to)} disabled={!st.to} className={`card !p-3.5 text-left grid gap-1.5 content-start relative ${st.to ? 'hover:!border-accent cursor-pointer' : 'cursor-default'}`}>
        <div className="flex items-center gap-2"><span className="w-7 h-7 rounded-lg bg-accent-soft text-accent grid place-items-center"><I size={15} /></span><span className="text-[11px] text-faint font-semibold">STEP {i + 1}</span></div>
        <p className="font-semibold text-[14px]">{st.title}</p>
        <p className="text-[13px] num">{st.value}</p>
        <p className="text-[11.5px] text-muted leading-snug">{st.detail}</p>
        <p className="text-[10.5px] text-faint mt-auto">like {st.like}</p>
      </button>; })}
    </section>

    <DataChecks />
    <Panel title={<span className="flex items-center gap-2"><Network size={16} /> Model view</span>} sub="Tables are your uploads; lines are relationships found in the data, labelled with how they matched. Dashed: the shared calendar every dated source joins on." id="erd">
      <div className="scroll-x"><svg viewBox={`0 0 1110 ${maxY}`} className="w-full min-w-[900px]" role="img" aria-label="Relationship diagram">
        {dm.calendar && <g>
          <rect x={455} y={maxY - 56} width={200} height={40} rx={20} fill="var(--target-soft)" stroke="var(--target)" />
          <text x={555} y={maxY - 31} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="var(--ink)">Calendar · {dm.calendar.days} days</text>
          {dm.sources.filter(s => s.from).map(s => { const b = box(s); const x = b.x + W / 2, y = b.y + b.h; return <path key={s.type} d={`M${x},${y} C${x},${maxY - 70} 555,${maxY - 100} 555,${maxY - 56}`} fill="none" stroke="var(--target)" strokeDasharray="3 4" strokeWidth={1.1} opacity={0.6} />; })}
        </g>}
        {edges.map(e => <path key={e.r.id} d={e.d} fill="none" stroke={e.r.method === 'channel' ? 'var(--c3)' : 'var(--accent)'} strokeWidth={2.2} />)}
        {dm.sources.map(s => { const b = box(s); return <g key={s.type}>
          <rect x={b.x} y={b.y} width={W} height={b.h} rx={12} fill="var(--surface)" stroke="var(--line-strong)" />
          <rect x={b.x} y={b.y} width={W} height={HEAD - 8} rx={12} fill="var(--accent-soft)" /><rect x={b.x} y={b.y + 20} width={W} height={HEAD - 28} fill="var(--accent-soft)" />
          <text x={b.x + 14} y={b.y + 18} fontSize={13.5} fontWeight={700} fill="var(--ink)">{s.label}</text>
          <text x={b.x + 14} y={b.y + 32} fontSize={10.5} fill="var(--muted)">{s.table} · {s.rows.toLocaleString()} rows</text>
          {b.fields.map((fl, i) => <g key={fl.key}>
            <text x={b.x + 14} y={b.y + HEAD + i * ROW + 14} fontSize={11.5} fill={KEYS.has(fl.key) ? 'var(--ink)' : 'var(--muted)'} fontWeight={KEYS.has(fl.key) ? 600 : 400}>{fl.key}</text>
            <text x={b.x + W - 14} y={b.y + HEAD + i * ROW + 14} fontSize={10.5} textAnchor="end" fill="var(--faint)">{fl.kind}{fl.kind === 'text' ? ` · ${fl.distinct.toLocaleString()}` : ''}</text>
          </g>)}
        </g>; })}
        {edges.map(e => { const label = `${e.r.matched}/${e.r.of} · ${e.r.method === 'channel' ? 'channel map' : e.r.method}`; return <g key={e.r.id + 'l'}>
          <rect x={e.lx - label.length * 3.2 - 8} y={e.ly - 11} width={label.length * 6.4 + 16} height={22} rx={11} fill="var(--surface)" stroke={e.r.method === 'channel' ? 'var(--c3)' : 'var(--accent)'} />
          <text x={e.lx} y={e.ly + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--ink)">{label}</text>
        </g>; })}
      </svg></div>
    </Panel>

    {(() => { const linked = new Set(dm.relations.flatMap(r => [r.a.type, r.b.type])); const alone = dm.sources.filter(x => !linked.has(x.type)); return alone.length > 0 && <div className="rounded-xl border border-line bg-sunken px-4 py-3 text-[13px]" id="standalone"><b>Standalone sources:</b> {alone.map(x => x.label).join(', ')} share no values with the others yet, so their insights are computed on their own{dm.calendar?.sources.some(t => alone.some(x => x.type === t)) ? ' (they still line up with the rest by date)' : ''}. Add a shared column (campaign, client, page, platform) to connect them.</div>; })()}

    <Panel title="Relationships" sub="Cardinality is read from the matched keys, the way Power BI sets one-to-many or many-to-many; many-to-many links also join on date so totals don't fan out." id="relations">
      {dm.relations.length === 0 ? <Empty icon={<Link2 size={18} />} title="No relationships yet" body="Upload two or more sources that share a column (campaign, client, page, platform) to connect them." /> :
        <div className="scroll-x"><table className="tbl min-w-[880px]"><thead><tr><th>From</th><th>To</th><th>How it matched</th><th className="r">Matched</th><th>Cardinality</th><th>Examples</th><th>Makes possible</th></tr></thead>
          <tbody>{dm.relations.map(r => <tr key={r.id}>
            <td><b className="font-medium">{srcBy.get(r.a.type)?.label}</b><span className="text-muted">.{r.a.field}</span></td>
            <td><b className="font-medium">{srcBy.get(r.b.type)?.label}</b><span className="text-muted">.{r.b.field}</span></td>
            <td><span className={`chip !h-[19px] ${r.method === 'exact' ? 'chip-good' : r.method === 'normalised' ? 'chip-info' : 'chip-accent'}`}>{METHOD[r.method]}</span></td>
            <td className="r num">{r.matched}/{r.of} <span className="text-faint">({(r.rate * 100).toFixed(0)}%)</span></td>
            <td className="text-muted whitespace-nowrap">{r.cardinality}{r.alsoOn ? ` + ${r.alsoOn}` : ''}</td>
            <td className="text-[12px] text-muted max-w-[260px]">{r.examples.slice(0, 2).map(([a, b]) => a === b ? `“${a}”` : `“${a}” ↔ “${b}”`).join(', ')}</td>
            <td className="text-[12.5px]">{r.usedFor}</td>
          </tr>)}</tbody></table></div>}
    </Panel>

    {dm.customers360 && <Panel title={<span className="flex items-center gap-2"><Users size={16} /> Customer 360: invoices × CRM</span>} sub="Invoice customers matched to CRM accounts despite different spellings (“Harbor & Hike” ↔ “Harbor and Hike”, “Co.” ↔ “Company”). Flags combine what neither source shows alone." id="c360">
      <div className="scroll-x"><table className="tbl min-w-[860px]"><thead><tr><th>Invoice name</th><th>CRM account</th><th>Tier</th><th>CRM status</th><th>Last order</th><th className="r">Invoiced</th><th className="r">Overdue</th><th>Flag</th></tr></thead>
        <tbody>{dm.customers360.map(c => <tr key={c.client}>
          <td className="font-medium">{c.client}</td><td className="text-muted">{c.crmName}</td><td>{c.segment}</td><td>{c.status}</td>
          <td className="text-muted whitespace-nowrap">{f.date(c.lastOrder)} <span className="text-faint">({c.daysSinceOrder}d)</span></td>
          <td className="r">{f.moneyC(c.invoiced)}</td><td className={`r ${c.overdue ? 'text-bad font-semibold' : 'text-faint'}`}>{c.overdue ? f.moneyC(c.overdue) : '–'}</td>
          <td>{c.flag === 'churned-owes' ? <span className="chip chip-bad">Churned but owes</span> : c.flag === 'at-risk' ? <span className="chip chip-warn">Owes, stopped ordering</span> : <span className="chip">OK</span>}</td>
        </tr>)}</tbody></table></div>
    </Panel>}

    {dm.daily.length > 0 && <Panel title="Correlated metrics: spend vs paid sessions" sub={`Joined on day. Correlation ${dm.spendTrafficR?.toFixed(2) ?? '–'}: paid traffic is explained by spend, so changes in organic traffic must come from somewhere else.`} id="corr"
      right={<button className="btn btn-ghost !h-8" onClick={() => go('campaign')}>Campaign report <ArrowRight size={14} /></button>}>
      <div className="h-[240px]"><ResponsiveContainer><ComposedChart data={dm.daily} margin={{ top: 6, right: 4, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" {...ax} tickFormatter={short} minTickGap={40} /><YAxis yAxisId="a" {...ax} tickFormatter={v => f.moneyC(v)} /><YAxis yAxisId="b" orientation="right" {...ax} tickFormatter={v => f.nC(v)} />
        <Tooltip {...tip} labelFormatter={(l: any) => f.date(l)} formatter={(v: any, n: any) => [n === 'Ad spend' ? f.money(v) : f.n(v), n]} /><Legend wrapperStyle={{ fontSize: 12 }} />
        <Line yAxisId="a" type="monotone" dataKey="spend" name="Ad spend" stroke="var(--target)" dot={false} strokeWidth={1.6} />
        <Line yAxisId="b" type="monotone" dataKey="paidSessions" name="Paid sessions" stroke="var(--accent)" dot={false} strokeWidth={2} />
        <Line yAxisId="b" type="monotone" dataKey="organicSessions" name="Organic sessions" stroke="var(--c3)" dot={false} strokeWidth={1.5} />
      </ComposedChart></ResponsiveContainer></div>
    </Panel>}
  </>;
}

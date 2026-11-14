import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, Brush, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Sparkles, ArrowRight, X, Wand2, Clock } from 'lucide-react';
import { Delta, Empty, Panel, PageHead, ax, tip, useFmt, CAT } from '../components/ui';
import { useData } from '../state/data';
import { NoData, SampleBanner } from './Dashboard';
import { Markdown } from './Assistant';
import { MicButton, SpeakToggle, useSpeakReplies } from '../components/Voice';
import { useActionPanel } from '../components/ActionPanel';
import { aggregate, buildFacts, GROUPS, METRICS, narrate, parseAsk, type Breakdown, type ExploreView, type MetricKey } from '../lib/explore';
import { addDays, daysBetween, fmtDay, type Grain } from '../lib/time';
import { areaOf } from '../lib/actions';
import { speak } from '../lib/voice';
import type { View } from '../components/Layout';
import type { ChannelGroup } from '../lib/campaign';

const GROUP_COLOR: Record<string, string> = { 'Paid Search': 'var(--c1)', 'Paid Social': 'var(--c2)', Display: 'var(--c5)', Email: 'var(--c6)', 'Organic Search': 'var(--c3)', 'Organic Social': 'var(--c4)', Referral: 'var(--c7)', Direct: 'var(--faint)', Unassigned: 'var(--line-strong)', Paid: 'var(--accent)', Organic: 'var(--c3)', Total: 'var(--accent)' };
const EXAMPLES = ['What happened during the week of Nov 2?', 'Hourly last 3 days for paid social', 'Organic search sessions in October', 'Weekly key events, paid vs organic', 'Spend by campaign last 30 days', 'Show the whole year monthly by channel'];
const GRAINS: [Grain, string][] = [['hour', 'Hour'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
const BREAKDOWNS: [Breakdown, string][] = [['group', 'Channel'], ['type', 'Paid vs organic'], ['campaign', 'Campaign'], ['none', 'Total']];

export function Explore({ go, onUpload }: { go: (v: View) => void; onUpload: () => void }) {
  const { model: m, visibleDocs } = useData();
  const f = useFmt();
  const ap = useActionPanel();
  const F = useMemo(() => buildFacts(visibleDocs.filter(d => d.includeInDashboard)), [visibleDocs]);
  const [v, setV] = useState<ExploreView>(() => ({ grain: 'day', from: addDays(m.asOf, -29), to: m.asOf, groups: [], campaign: null, metric: 'sessions', breakdown: 'group' }));
  const [q, setQ] = useState(''); const [heard, setHeard] = useState<{ question: string; understood: string[] } | null>(null);
  const [speakOn, setSpeakOn] = useSpeakReplies();
  useEffect(() => { if (F.to && (v.to > F.to || v.from < F.from)) setV(x => ({ ...x, from: [addDays(F.to, -29), F.from].sort().reverse()[0], to: F.to })); }, [F.from, F.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<ExploreView>) => setV(x => {
    let n = { ...x, ...p };
    if (n.grain === 'hour' && F.hourFrom && F.hourTo) { if (n.from < F.hourFrom) n.from = F.hourFrom; if (n.to > F.hourTo) n.to = F.hourTo; if (n.to < n.from) n = { ...n, from: F.hourFrom, to: F.hourTo }; if (daysBetween(n.from, n.to) > 13) n.from = addDays(n.to, -13); }
    if (n.grain === 'month' && daysBetween(n.from, n.to) < 59 && !p.from) n.from = F.from;
    if (n.grain === 'week' && daysBetween(n.from, n.to) < 27 && !p.from) n.from = [addDays(n.to, -83), F.from].sort().reverse()[0];
    return n;
  });
  const a = useMemo(() => (F.daily.length ? aggregate(F, v) : null), [F, v]);
  const why = m.campaign?.wrong.find(x => x.kind === 'Explained');
  const hints = why ? [{ lastDays: addDays(m.asOf, -4), text: `**Why organic search fell:** ${why.title.replace(/^Why: /, '')}.` }] : [];
  const story = a ? narrate(v, a, { money: f.moneyC, n: f.nC }, v.groups.length && !v.groups.includes('Organic Search') ? [] : hints) : '';

  const submit = (text = q) => {
    const t = text.trim(); if (!t) return;
    const p = parseAsk(t, { asOf: F.to || m.asOf, from: F.from, hourFrom: F.hourFrom, campaigns: F.campaigns });
    const nv: Partial<ExploreView> = { groups: [], campaign: null, ...p.view };
    if (nv.from && nv.to && !p.view.grain) { const d = daysBetween(nv.from, nv.to); nv.grain = d <= 2 && F.hourFrom ? 'hour' : d > 150 ? 'month' : d > 60 ? 'week' : 'day'; }
    set(nv); setHeard({ question: t, understood: p.understood.length ? p.understood : ['no period or filter found; showing the current view'] }); setQ('');
  };
  useEffect(() => { if (speakOn && heard && story) speak(story); }, [story]); // eslint-disable-line react-hooks/exhaustive-deps

  const head = <PageHead eyebrow="Explore" title="Slice it any way" sub="Pick a time grain, drag the range, filter channels or campaigns, or just ask about a period. Every chart, number and the narrative below update together." right={<SpeakToggle on={speakOn} set={setSpeakOn} />} />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;
  if (!a) return <>{head}<div className="card"><Empty icon={<Clock size={18} />} title="Nothing to explore yet" body="Upload paid media, GA4 or organic social exports to explore them over time." /></div></>;

  const met = METRICS.find(x => x.key === v.metric)!;
  const fmtV = (n: number) => met.money ? f.moneyC(n) : met.pct ? (n * 100).toFixed(2) + '%' : met.ratio ? n.toFixed(2) + '×' : f.nC(n);
  const ratio = !!(met.pct || met.ratio || v.metric === 'cpa');
  const overview = (() => { const src = v.grain === 'hour' ? F.hourly : F.daily; const by = new Map<string, number>(); for (const x of src) by.set(x.date, (by.get(x.date) ?? 0) + x.sessions + x.spend / 10); return [...by.entries()].sort((p, q2) => p[0].localeCompare(q2[0])).map(([d, val]) => ({ d, val })); })();
  const si = Math.max(0, overview.findIndex(o => o.d >= v.from)), ei = Math.max(si, (() => { let i = overview.length - 1; while (i > 0 && overview[i].d > v.to) i--; return i; })());
  const kpis: [MetricKey, string][] = [['sessions', 'Sessions'], ['keyEvents', 'Key events'], ['convRate', 'Conversion rate'], ['spend', 'Ad spend'], ['revenue', 'Revenue'], ['roas', 'ROAS']];
  const toggle = (g: ChannelGroup) => set({ groups: v.groups.includes(g) ? v.groups.filter(x => x !== g) : [...v.groups, g] });
  const related = m.insights.filter(i => !v.groups.length || v.groups.some(g => { const ar = areaOf(i); return (g === 'Organic Search' || g === 'Referral') ? ar === 'seo' : g === 'Organic Social' ? ar === 'social' : ['Paid Search', 'Paid Social', 'Display', 'Email'].includes(g) ? ar === 'paid' || ar === 'tracking' : false; })).slice(0, 3);
  const many = a.buckets.length > 70;

  return <>
    {head}<SampleBanner onUpload={onUpload} />
    <section className="card !p-4 grid gap-3" id="narrate">
      <form className="flex gap-2 items-center" onSubmit={e => { e.preventDefault(); submit(); }}>
        <div className="flex-1 relative"><Wand2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-accent" />
          <input className="input !h-11 !pl-9" value={q} onChange={e => setQ(e.target.value)} placeholder="Ask about a period: “What happened during the week of Nov 2?”" id="narrate-input" aria-label="Ask about a period" /></div>
        <MicButton onText={setQ} onDone={t => submit(t)} />
        <button className="btn btn-primary !h-11" id="narrate-go" disabled={!q.trim()}>Show me</button>
      </form>
      <div className="flex gap-1.5 flex-wrap">{EXAMPLES.map(x => <button key={x} className="chip hover:!bg-accent-soft hover:!text-ink" onClick={() => submit(x)}>{x}</button>)}</div>
      {heard && <div className="flex items-center gap-2 flex-wrap text-[12.5px]"><span className="text-faint">“{heard.question}” →</span>{heard.understood.map(u => <span key={u} className="chip chip-accent">{u}</span>)}<button className="text-faint hover:text-ink" onClick={() => setHeard(null)} aria-label="Clear"><X size={13} /></button></div>}
    </section>

    <section className="card !p-5 grid gap-3 bg-accent-soft/40" id="explore-story">
      <span className="eyebrow flex items-center gap-1.5"><Sparkles size={12} /> What happened in this view</span>
      <div className="text-[15.5px] leading-relaxed max-w-[110ch]"><Markdown text={story} /></div>
      {related.length > 0 && <div className="flex gap-2 flex-wrap items-center"><span className="text-[12px] text-faint">Act on it:</span>{related.map(i => <button key={i.id} className="btn !h-8 text-[12.5px]" onClick={() => ap.open(i)}>{i.title.length > 60 ? i.title.slice(0, 58) + '…' : i.title} <ArrowRight size={13} /></button>)}</div>}
    </section>

    <section className="card !p-4 grid gap-3" id="explore-controls">
      <div className="flex gap-3 flex-wrap items-center">
        <div className="seg" role="group" aria-label="Time grain">{GRAINS.map(([g, l]) => <button key={g} aria-pressed={v.grain === g} disabled={g === 'hour' && !F.hourly.length} title={g === 'hour' && !F.hourly.length ? 'Upload an export with an Hour column' : ''} onClick={() => set({ grain: g })} id={`grain-${g}`}>{l}</button>)}</div>
        <div className="seg" role="group" aria-label="Range">{([['24h', 1], ['7d', 7], ['30d', 30], ['90d', 90], ['12m', 365]] as [string, number][]).map(([l, n]) => <button key={l} onClick={() => set({ from: [addDays(v.grain === 'hour' && F.hourTo ? F.hourTo : F.to, -(n - 1)), v.grain === 'hour' && F.hourFrom ? F.hourFrom : F.from].sort().reverse()[0], to: v.grain === 'hour' && F.hourTo ? F.hourTo : F.to, ...(n === 1 ? { grain: F.hourly.length ? 'hour' as Grain : 'day' as Grain } : n >= 365 && v.grain === 'day' ? { grain: 'week' as Grain } : {}) })} aria-pressed={daysBetween(v.from, v.to) + 1 === n && v.to === (v.grain === 'hour' ? F.hourTo : F.to)}>{l}</button>)}</div>
        <span className="text-[13px] font-medium num" id="range-label">{fmtDay(v.from)}{v.from !== v.to ? ` – ${fmtDay(v.to)}` : ''} <span className="text-faint">· {a.span} day{a.span > 1 ? 's' : ''}{v.grain === 'hour' ? ` · ${a.buckets.length} hours` : ''}</span></span>
        <div className="ml-auto flex gap-2 items-center flex-wrap">
          <select className="input !w-auto !h-9" value={v.metric} onChange={e => set({ metric: e.target.value as MetricKey })} aria-label="Metric" id="metric">{METRICS.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
          <select className="input !w-auto !h-9" value={v.breakdown} onChange={e => set({ breakdown: e.target.value as Breakdown })} aria-label="Break down by" id="breakdown">{BREAKDOWNS.map(([k, l]) => <option key={k} value={k}>By {l.toLowerCase()}</option>)}</select>
          <select className="input !w-auto !h-9 max-w-[200px]" value={v.campaign ?? ''} onChange={e => set({ campaign: e.target.value || null })} aria-label="Campaign"><option value="">All campaigns</option>{F.campaigns.map(c => <option key={c} value={c}>{c}</option>)}</select>
        </div>
      </div>
      <div className="h-[64px]" aria-label="Range slider"><ResponsiveContainer><AreaChart data={overview} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
        <Area type="monotone" dataKey="val" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.15} isAnimationActive={false} />
        <Brush dataKey="d" height={26} stroke="var(--accent)" fill="var(--surface)" travellerWidth={10} startIndex={si} endIndex={ei} tickFormatter={(d: string) => fmtDay(d).replace(/, \d{4}$/, '')}
          onChange={(r: { startIndex?: number; endIndex?: number }) => { if (r.startIndex === undefined || r.endIndex === undefined) return; set({ from: overview[r.startIndex].d, to: overview[r.endIndex].d }); }} />
      </AreaChart></ResponsiveContainer></div>
      <div className="flex gap-1.5 flex-wrap items-center" aria-label="Channel filter"><span className="text-[12px] text-faint mr-1">Channels:</span>
        <button className={`chip ${!v.groups.length ? 'chip-accent' : ''}`} onClick={() => set({ groups: [] })}>All</button>
        {GROUPS.filter(g => F.groups.includes(g)).map(g => <button key={g} className={`chip ${v.groups.includes(g) ? '!text-ink !bg-accent-soft ring-1 ring-accent' : ''}`} onClick={() => toggle(g)}><span className="w-2 h-2 rounded-full" style={{ background: GROUP_COLOR[g] }} />{g}</button>)}
      </div>
    </section>

    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3" id="explore-kpis">{kpis.map(([k, l]) => { const mm = METRICS.find(x => x.key === k)!; const cur = a.totals[k], prev = a.prev[k];
      return <button key={k} onClick={() => set({ metric: k })} className={`card !p-4 grid gap-1 text-left ${v.metric === k ? '!border-accent ring-1 ring-accent/40' : ''}`}><span className="eyebrow">{l}</span>
        <span className="text-[23px] font-semibold num leading-tight">{mm.money ? f.moneyC(cur) : mm.pct ? (cur * 100).toFixed(2) + '%' : mm.ratio ? cur.toFixed(2) + '×' : f.nC(cur)}</span>
        <Delta v={prev ? cur / prev - 1 : null} suffix="vs prior" /></button>; })}</div>

    <Panel title={`${met.label} by ${v.grain}${v.breakdown !== 'none' ? `, by ${BREAKDOWNS.find(b => b[0] === v.breakdown)![1].toLowerCase()}` : ''}`} sub={`From ${met.from}. Click a channel in the legend or the bars below to filter.`} id="explore-main">
      <div className="h-[330px]"><ResponsiveContainer>{ratio
        ? <LineChart data={a.buckets} margin={{ top: 6, right: 8, left: -4, bottom: 0 }}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...ax} minTickGap={24} /><YAxis {...ax} tickFormatter={fmtV} /><Tooltip {...tip} formatter={(x: any, n: any) => [fmtV(x), n]} /><Legend wrapperStyle={{ fontSize: 12 }} />
          {a.series.map((s, n) => <Line key={s} type="monotone" dataKey={s} stroke={GROUP_COLOR[s] ?? CAT[n % CAT.length]} dot={false} strokeWidth={2} isAnimationActive={false} />)}</LineChart>
        : many ? <AreaChart data={a.buckets} margin={{ top: 6, right: 8, left: -4, bottom: 0 }}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...ax} minTickGap={30} /><YAxis {...ax} tickFormatter={fmtV} /><Tooltip {...tip} formatter={(x: any, n: any) => [fmtV(x), n]} /><Legend wrapperStyle={{ fontSize: 12 }} onClick={(e: any) => GROUPS.includes(e.value) && toggle(e.value)} />
          {a.series.map((s, n) => <Area key={s} type="monotone" dataKey={s} stackId="1" stroke={GROUP_COLOR[s] ?? CAT[n % CAT.length]} fill={GROUP_COLOR[s] ?? CAT[n % CAT.length]} fillOpacity={0.45} isAnimationActive={false} />)}</AreaChart>
        : <BarChart data={a.buckets} margin={{ top: 6, right: 8, left: -4, bottom: 0 }}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...ax} minTickGap={16} /><YAxis {...ax} tickFormatter={fmtV} /><Tooltip {...tip} formatter={(x: any, n: any) => [fmtV(x), n]} /><Legend wrapperStyle={{ fontSize: 12 }} onClick={(e: any) => GROUPS.includes(e.value) && toggle(e.value)} />
          {a.series.map((s, n) => <Bar key={s} dataKey={s} stackId="1" fill={GROUP_COLOR[s] ?? CAT[n % CAT.length]} isAnimationActive={false} />)}</BarChart>}
      </ResponsiveContainer></div>
    </Panel>

    <div className="grid xl:grid-cols-[1fr_1.15fr] gap-5">
      <Panel title={`${met.label} by channel`} sub="Click a bar to filter everything to that channel (cross-filter)." id="explore-channels">
        <div className="h-[300px]"><ResponsiveContainer><BarChart data={a.byGroup.map(g => ({ name: g.group, val: g.cur[v.metric], prev: g.prev[v.metric] }))} layout="vertical" margin={{ top: 0, right: 16, left: 20, bottom: 0 }}>
          <XAxis type="number" {...ax} tickFormatter={fmtV} /><YAxis type="category" dataKey="name" {...ax} width={110} />
          <Tooltip {...tip} formatter={(x: any, n: any) => [fmtV(x), n === 'val' ? 'This period' : 'Previous period']} />
          <Bar dataKey="prev" fill="var(--line-strong)" radius={[0, 3, 3, 0]} barSize={7} isAnimationActive={false} />
          <Bar dataKey="val" radius={[0, 4, 4, 0]} barSize={12} onClick={(d: any) => toggle(d.name)} cursor="pointer" isAnimationActive={false}>{a.byGroup.map(g => <Cell key={g.group} fill={GROUP_COLOR[g.group]} fillOpacity={!v.groups.length || v.groups.includes(g.group) ? 1 : 0.3} />)}</Bar>
        </BarChart></ResponsiveContainer></div>
      </Panel>
      {a.heat ? <Panel title="When it happens: weekday × hour" sub={`${['sessions', 'spend', 'revenue'].includes(v.metric) ? met.label : 'Key events'} from the hourly exports (${F.hourFrom ? fmtDay(F.hourFrom) : ''} – ${F.hourTo ? fmtDay(F.hourTo) : ''}).`} id="explore-heat">
        <Heat heat={a.heat} fmt={fmtV} />
      </Panel> : <Panel title="Hourly detail" sub="Upload exports with an Hour column (GA4 “Hour”, ad platform “Hour of day”) to see hour-by-hour patterns."><Empty icon={<Clock size={18} />} title="No hourly data" body="Day, week and month views work with daily exports." /></Panel>}
    </div>

    {a.camps.length > 0 && <Panel title="Campaigns in this view" sub="Spend and revenue from the platforms; sessions and key events from GA4, joined on the campaign tag." id="explore-campaigns">
      <div className="scroll-x"><table className="tbl min-w-[860px]"><thead><tr><th>Campaign</th><th>Channel</th><th className="r">Spend</th><th className="r">Clicks</th><th className="r">Sessions</th><th className="r">Key events</th><th className="r">Revenue</th><th className="r">ROAS</th><th className="r">vs prior</th></tr></thead>
        <tbody>{a.camps.slice(0, 12).map(c => <tr key={c.campaign} className={`cursor-pointer ${v.campaign === c.campaign ? 'bg-accent-soft' : ''}`} onClick={() => set({ campaign: v.campaign === c.campaign ? null : c.campaign })}>
          <td className="font-medium">{c.campaign}</td><td className="text-muted">{c.group}</td><td className="r">{f.moneyC(c.cur.spend)}</td><td className="r">{f.nC(c.cur.clicks)}</td><td className="r">{f.nC(c.cur.sessions)}</td><td className="r">{f.n(c.cur.keyEvents)}</td><td className="r">{f.moneyC(c.cur.revenue)}</td>
          <td className={`r font-medium ${c.cur.roas < 1.5 && c.cur.spend ? 'text-bad' : ''}`}>{c.cur.spend ? c.cur.roas.toFixed(2) + '×' : '–'}</td><td className="r"><Delta v={c.prev.revenue ? c.cur.revenue / c.prev.revenue - 1 : null} /></td>
        </tr>)}</tbody></table></div>
    </Panel>}
    <div className="flex justify-end"><button className="btn btn-ghost" onClick={() => go('insights')}>See all insights and actions <ArrowRight size={14} /></button></div>
  </>;
}

function Heat({ heat, fmt }: { heat: number[][]; fmt: (n: number) => string }) {
  const max = Math.max(...heat.flat(), 1); const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return <div className="grid gap-[3px]" style={{ gridTemplateColumns: '34px repeat(24, minmax(0, 1fr))' }}>
    <span />{Array.from({ length: 24 }, (_, h) => <span key={h} className="text-[9.5px] text-faint text-center">{h % 3 === 0 ? (h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : h - 12 + 'p') : ''}</span>)}
    {heat.map((row, d) => [<span key={'l' + d} className="text-[11px] text-muted self-center">{days[d]}</span>, ...row.map((x, h) => <span key={d + '-' + h} title={`${days[d]} ${h}:00 · ${fmt(x)}`} className="rounded-[3px] h-[26px]" style={{ background: `color-mix(in oklab, var(--accent) ${Math.round((x / max) * 100)}%, var(--sunken))` }} />)])}
  </div>;
}

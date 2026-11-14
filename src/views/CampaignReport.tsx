import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import { CheckCircle2, XCircle, ArrowRight, Megaphone, Search as SearchIcon, Share2, MousePointerClick, BarChart3, Download } from 'lucide-react';
import { Delta, Empty, Panel, PageHead, ax, tip, useFmt } from '../components/ui';
import { useData } from '../state/data';
import { NoData, SampleBanner } from './Dashboard';
import type { View } from '../components/Layout';
import type { Finding } from '../lib/campaign';
import { saveFile } from '../lib/claude';
import { useActionPanel } from '../components/ActionPanel';
import { fromFinding } from '../lib/actions';

const KIND_TONE: Record<Finding['kind'], string> = { 'Top driver': 'chip-good', 'Format winner': 'chip-good', Correlation: 'chip-info', Detractor: 'chip-bad', 'Unexpected change': 'chip-bad', Explained: 'chip-info', 'Tracking gap': 'chip-warn', Concentration: 'chip-warn' };
const short = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function CampaignReport({ go, onUpload }: { go: (v: View, a?: string) => void; onUpload: () => void }) {
  const { model: m, settings } = useData();
  const f = useFmt();
  const c = m.campaign;
  const period = settings.range === 365 ? '12 months' : settings.range + ' days';
  const head = <PageHead eyebrow={`Campaign report · last ${period} to ${f.date(m.asOf)}`} title="What worked, what didn't"
    sub="Paid platforms, organic social, GA4 and Search Console mapped onto one channel list, one set of measures and one calendar. GA4 counts sessions and key events; platforms supply spend and revenue."
    right={c && <div className="flex gap-1.5 flex-wrap">{([['Paid media', c.has.paid], ['Organic social', c.has.social], ['GA4', c.has.web], ['Search Console', c.has.search]] as [string, boolean][]).map(([l, ok]) => <span key={l} className={`chip ${ok ? 'chip-good' : ''}`}>{ok ? '✓' : '–'} {l}</span>)}</div>} />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;
  if (!c) return <>{head}<div className="card"><Empty icon={<Megaphone size={20} />} title="No campaign data yet" body="Upload a paid media export, organic social posts, a GA4 traffic export or Search Console queries to build the campaign report." action={<button className="btn btn-primary" onClick={onUpload}>Upload files</button>} /></div></>;
  const b = c.blended;
  const kpis: [string, string, number | null, boolean?, string?][] = [
    ['Paid spend', f.moneyC(b.spend), null, false, `${c.channels.filter(x => x.paid && x.spend).length} paid channels`],
    ['Platform revenue', f.moneyC(b.revenue), null, false, 'as reported by the ad platforms'],
    ['Blended ROAS', b.roas.toFixed(2) + '×', null, false, 'revenue ÷ all paid spend'],
    ['Sessions', f.nC(b.sessions), b.prevSessions ? b.sessions / b.prevSessions - 1 : null, false, `${(c.paidShare.sessions * 100).toFixed(0)}% paid · ${(100 - c.paidShare.sessions * 100).toFixed(0)}% organic`],
    ['Key events (GA4)', f.nC(b.keyEvents), b.prevKeyEvents ? b.keyEvents / b.prevKeyEvents - 1 : null, false, `${(c.paidShare.keyEvents * 100).toFixed(0)}% from paid`],
    ['Cost per key event', f.money(b.cpa), null, true, 'paid spend ÷ all key events'],
  ];
  const exportCsv = () => {
    const rows = [['Channel', 'Type', 'Sessions', 'Change %', 'Key events', 'Conversion %', 'Spend', 'Revenue', 'ROAS', 'Cost per key event'], ...c.channels.map(x => [x.group, x.paid ? 'Paid' : 'Organic', Math.round(x.sessions), (x.change * 100).toFixed(1), Math.round(x.keyEvents), (x.convRate * 100).toFixed(2), Math.round(x.spend), Math.round(x.revenue), x.roas?.toFixed(2) ?? '', x.cpa?.toFixed(2) ?? ''])];
    saveFile('campaign-report-channels.csv', new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' }));
  };
  const maxShare = Math.max(...c.channels.map(x => x.share));
  const typeData = c.social?.byType.slice(0, 8).map(t => ({ name: `${t.platform} ${t.type}`, eng: +(t.engRate * 100).toFixed(2), posts: t.posts })) ?? [];

  return <>
    {head}<SampleBanner onUpload={onUpload} />
    <section className="card !p-6 grid gap-2 bg-accent-soft/40" id="cr-summary">
      <span className="eyebrow">Summary</span>
      <p className="display text-[23px] leading-[1.3] max-w-[95ch]">{c.summary}</p>
    </section>

    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">{kpis.map(([l, v, d, inv, note]) => <div key={l} className="card !p-4 grid gap-1">
      <span className="eyebrow">{l}</span><span className="text-[24px] font-semibold num leading-tight">{v}</span>
      {d !== null ? <Delta v={d} invert={inv} suffix={`vs prior ${period}`} /> : <span className="text-[11.5px] text-faint">{note}</span>}
    </div>)}</div>

    <div className="grid lg:grid-cols-2 gap-5" id="cr-findings">
      <Panel title={<span className="flex items-center gap-2"><CheckCircle2 size={17} className="text-good" /> What went well</span>} sub="Top drivers, winning formats and channels that beat their peers.">
        <ul className="grid gap-3">{c.well.length ? c.well.map(x => <FindingRow key={x.title} f={x} good />) : <li className="text-muted text-[13px]">Nothing stands out yet for this period.</li>}</ul>
      </Panel>
      <Panel title={<span className="flex items-center gap-2"><XCircle size={17} className="text-bad" /> What went wrong</span>} sub="Detractors, unexpected changes (with the reason, when another source explains it) and tracking gaps.">
        <ul className="grid gap-3">{c.wrong.length ? c.wrong.map(x => <FindingRow key={x.title} f={x} />) : <li className="text-muted text-[13px]">No problems found for this period.</li>}</ul>
      </Panel>
    </div>

    <Panel title="What to do next" sub="One action per finding, most valuable first." id="cr-actions">
      <ol className="grid gap-2">{c.actions.map((a, i) => <li key={a} className="flex gap-3 items-start text-[14px]"><span className="w-6 h-6 rounded-full bg-accent text-accent-ink grid place-items-center text-[12px] font-semibold shrink-0">{i + 1}</span><span className="pt-0.5">{a}</span></li>)}</ol>
    </Panel>

    <Panel title="Channel scorecard" sub="GA4 default channel groups. Sessions and key events from GA4; spend and revenue from the ad platforms, mapped to the same groups." id="cr-channels"
      right={<button className="btn !h-8" onClick={exportCsv}><Download size={14} /> Export</button>}>
      <div className="scroll-x"><table className="tbl min-w-[860px]"><thead><tr><th>Channel</th><th className="r">Sessions</th><th className="r">vs prior</th><th>Share</th><th className="r">Key events</th><th className="r">Conv.</th><th className="r">Spend</th><th className="r">Revenue</th><th className="r">ROAS</th><th className="r">Cost / key event</th></tr></thead>
        <tbody>{c.channels.map(x => <tr key={x.group}>
          <td><div className="flex items-center gap-2"><span className={`chip ${x.paid ? 'chip-accent' : ''} !h-[19px]`}>{x.paid ? 'Paid' : 'Organic'}</span><b className="font-medium">{x.group}</b></div></td>
          <td className="r">{f.n(x.sessions)}</td><td className="r"><Delta v={x.prevSessions ? x.change : null} /></td>
          <td><div className="h-2 rounded-full bg-sunken w-24 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(x.share / maxShare) * 100}%`, background: x.paid ? 'var(--accent)' : 'var(--c3)' }} /></div></td>
          <td className="r">{f.n(x.keyEvents)}</td><td className="r">{(x.convRate * 100).toFixed(2)}%</td>
          <td className="r">{x.spend ? f.moneyC(x.spend) : '–'}</td><td className="r">{x.revenue ? f.moneyC(x.revenue) : '–'}</td>
          <td className={`r font-medium ${x.roas !== null ? (x.roas * 100 - 100 >= settings.roiBenchmark ? 'text-good' : x.roas < 1.5 ? 'text-bad' : '') : ''}`}>{x.roas !== null ? x.roas.toFixed(2) + '×' : '–'}</td>
          <td className="r">{x.cpa !== null ? f.money(x.cpa) : '–'}</td>
        </tr>)}</tbody></table></div>
    </Panel>

    <div className="grid xl:grid-cols-[1.4fr_1fr] gap-5">
      <Panel title="Paid vs organic traffic, with spend" sub="Daily sessions by type (GA4) against paid spend (platforms)." id="cr-trend">
        <div className="h-[280px]"><ResponsiveContainer><ComposedChart data={c.daily} margin={{ top: 6, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" {...ax} tickFormatter={short} minTickGap={40} /><YAxis yAxisId="s" {...ax} tickFormatter={v => f.nC(v)} /><YAxis yAxisId="m" orientation="right" {...ax} tickFormatter={v => f.moneyC(v)} />
          <Tooltip {...tip} labelFormatter={(l: any) => f.date(l)} formatter={(v: any, n: any) => [n === 'Spend' ? f.money(v) : f.n(v), n]} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area yAxisId="s" type="monotone" dataKey="organic" name="Organic sessions" stackId="1" stroke="var(--c3)" fill="var(--c3)" fillOpacity={0.35} />
          <Area yAxisId="s" type="monotone" dataKey="paid" name="Paid sessions" stackId="1" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.35} />
          <Line yAxisId="m" type="monotone" dataKey="spend" name="Spend" stroke="var(--target)" dot={false} strokeWidth={1.6} />
        </ComposedChart></ResponsiveContainer></div>
      </Panel>
      {c.search ? <Panel title={<span className="flex items-center gap-2"><SearchIcon size={16} /> Search Console vs GA4 organic</span>} sub={`Clicks and sessions move together (r = ${(c.search.clicksVsSessionsR ?? 0).toFixed(2)}); the dashed line is non-brand average position (lower is better).`} id="cr-search">
        <div className="h-[280px]"><ResponsiveContainer><ComposedChart data={c.search.daily} margin={{ top: 6, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" {...ax} tickFormatter={short} minTickGap={40} /><YAxis yAxisId="c" {...ax} tickFormatter={v => f.nC(v)} /><YAxis yAxisId="p" orientation="right" reversed {...ax} domain={[0, 'auto']} />
          <Tooltip {...tip} labelFormatter={(l: any) => f.date(l)} formatter={(v: any, n: any) => [n === 'Avg position' ? v : f.n(v), n]} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line yAxisId="c" type="monotone" dataKey="sessions" name="GA4 organic sessions" stroke="var(--c3)" dot={false} strokeWidth={2} />
          <Line yAxisId="c" type="monotone" dataKey="clicks" name="Search Console clicks" stroke="var(--c1)" dot={false} strokeWidth={1.5} />
          <Line yAxisId="p" type="monotone" dataKey="position" name="Avg position" stroke="var(--bad)" dot={false} strokeDasharray="4 3" strokeWidth={1.5} />
        </ComposedChart></ResponsiveContainer></div>
      </Panel> : <Panel title="Search Console" sub="Upload a Search Console export to explain organic search changes."><Empty icon={<SearchIcon size={18} />} title="Not connected" body="Queries, clicks, impressions and position by day." /></Panel>}
    </div>

    {m.data.campaigns && <Panel title={<span className="flex items-center gap-2"><MousePointerClick size={16} /> Campaign journey</span>} sub="Each campaign followed from ad click to tagged site session to key event to revenue, joined on campaign name and day." id="cr-journey"
      right={<button className="btn btn-ghost !h-8" onClick={() => go('datamodel')}>How it's joined <ArrowRight size={14} /></button>}>
      <div className="scroll-x"><table className="tbl min-w-[900px]"><thead><tr><th>Campaign</th><th>Network</th><th className="r">Spend</th><th className="r">Ad clicks</th><th className="r">Tagged sessions</th><th>Arrive tagged</th><th className="r">Key events</th><th className="r">Revenue</th><th className="r">ROAS</th><th className="r">Rev / session</th></tr></thead>
        <tbody>{m.data.campaigns.map(x => <tr key={x.campaign}>
          <td className="font-medium">{x.campaign}</td><td className="text-muted">{x.platform}</td><td className="r">{f.moneyC(x.spend)}</td><td className="r">{f.n(x.clicks)}</td><td className="r">{f.n(x.sessions)}</td>
          <td><div className="flex items-center gap-2"><div className="h-2 rounded-full bg-sunken w-20 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, x.tagged * 100)}%`, background: x.tagged < 0.5 ? 'var(--bad)' : 'var(--good)' }} /></div><span className={`text-[12px] num ${x.tagged < 0.5 ? 'text-bad font-semibold' : 'text-muted'}`}>{(x.tagged * 100).toFixed(0)}%</span></div></td>
          <td className="r">{f.n(x.keyEvents)}</td><td className="r">{f.moneyC(x.revenue)}</td><td className="r">{x.spend ? (x.revenue / x.spend).toFixed(2) + '×' : '–'}</td><td className="r">{f.money(x.revPerSession)}</td>
        </tr>)}</tbody></table></div>
    </Panel>}

    {c.social && <Panel title={<span className="flex items-center gap-2"><Share2 size={16} /> Organic social</span>} sub="Posts and reach from the platforms, joined to GA4 social sessions and key events by platform and day." id="cr-social">
        <div className="scroll-x"><table className="tbl min-w-[620px]"><thead><tr><th>Platform</th><th className="r">Posts</th><th className="r">Reach</th><th className="r">Engagement</th><th className="r">Link clicks</th><th className="r">Sessions</th><th className="r">Key events</th><th className="r">Conv.</th><th className="r">Reach / post trend</th></tr></thead>
          <tbody>{c.social.byPlatform.map(x => <tr key={x.platform}><td className="font-medium">{x.platform}</td><td className="r">{x.posts}</td><td className="r">{f.nC(x.reach)}</td><td className="r">{(x.engRate * 100).toFixed(1)}%</td><td className="r">{f.n(x.clicks)}</td><td className="r">{f.n(x.sessions)}</td><td className="r">{f.n(x.keyEvents)}</td><td className="r">{(x.convRate * 100).toFixed(1)}%</td><td className="r"><Delta v={x.reachTrend} /></td></tr>)}</tbody></table></div>
      </Panel>}

    <div className="grid xl:grid-cols-[1fr_1.4fr] gap-5">
      {c.social && <Panel title={<span className="flex items-center gap-2"><BarChart3 size={16} /> Engagement rate by format</span>} sub="Which post formats earn attention, per platform.">
        <div className="h-[240px]"><ResponsiveContainer><BarChart data={typeData} layout="vertical" margin={{ top: 0, right: 16, left: 30, bottom: 0 }}>
          <XAxis type="number" {...ax} tickFormatter={v => v + '%'} /><YAxis type="category" dataKey="name" {...ax} width={120} />
          <Tooltip {...tip} formatter={(v: any) => [v + '%', 'Engagement rate']} />
          <Bar dataKey="eng" radius={[0, 4, 4, 0]}>{typeData.map((_, i) => <Cell key={i} fill={i === 0 ? 'var(--accent)' : 'var(--c3)'} fillOpacity={i === 0 ? 1 : 0.55} />)}</Bar>
        </BarChart></ResponsiveContainer></div>
      </Panel>}

    {c.search && <Panel title="Search queries" sub="Non-brand queries that moved in the last 5 days against the 4 weeks before." id="cr-queries">
      <div className="scroll-x"><table className="tbl min-w-[560px]"><thead><tr><th>Query</th><th>Type</th><th className="r">Clicks</th><th className="r">Impressions</th><th className="r">Position before</th><th className="r">Last 5 days</th><th className="r">Change</th></tr></thead>
        <tbody>{c.search.queries.map(q => { const d = q.recentPosition - q.priorPosition; return <tr key={q.query}><td className="font-medium">{q.query}</td><td><span className={`chip !h-[19px] ${q.brand ? 'chip-accent' : ''}`}>{q.brand ? 'Brand' : 'Non-brand'}</span></td><td className="r">{f.n(q.clicks)}</td><td className="r">{f.nC(q.impressions)}</td><td className="r">{q.priorPosition.toFixed(1)}</td><td className="r">{q.recentPosition.toFixed(1)}</td><td className={`r font-semibold ${d > 1.5 ? 'text-bad' : d < -1.5 ? 'text-good' : 'text-faint'}`}>{d > 0 ? '▼ ' : d < 0 ? '▲ ' : ''}{Math.abs(d).toFixed(1)}</td></tr>; })}</tbody></table></div>
    </Panel>}
    </div>
  </>;
}

function FindingRow({ f, good }: { f: Finding; good?: boolean }) {
  const ap = useActionPanel();
  return <li className={`rounded-xl border p-3.5 grid gap-1.5 ${good ? 'border-good/25 bg-good-soft/30' : f.kind === 'Explained' ? 'border-info/30 bg-info-soft/30 ml-5' : 'border-bad/20 bg-bad-soft/25'}`}>
    <div className="flex items-center gap-1.5 flex-wrap"><span className={`chip !h-[19px] ${KIND_TONE[f.kind]}`}>{f.kind}</span>{f.sources.map(s => <span key={s} className="chip !h-[19px]">{s}</span>)}{f.metric && <span className="ml-auto text-[13px] font-semibold num">{f.metric}</span>}</div>
    <p className="font-semibold text-[14px] leading-snug">{f.title}</p>
    <p className="text-[13px] text-muted">{f.detail}</p>
    <div><button className={`btn !h-7 text-[12px] ${good ? '' : 'btn-primary'}`} onClick={() => ap.open(fromFinding(f))}>{good ? 'Scale it' : f.kind === 'Explained' ? 'Act on the cause' : 'Take action'} <ArrowRight size={13} /></button></div>
  </li>;
}

import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, BarChart3, Lightbulb, Target, ArrowRight, X, RotateCcw, Sparkles, Send, MoreHorizontal, ChevronDown, Calculator, ShieldCheck } from 'lucide-react';
import { Empty, PageHead, Spark } from '../components/ui';
import { useData } from '../state/data';
import { NoData, SampleBanner } from './Dashboard';
import type { View } from '../components/Layout';
import { useActionPanel } from '../components/ActionPanel';
import { areaOf, nice, playbook } from '../lib/actions';
import { useAuth } from '../state/auth';
import { dataChecks } from '../lib/checks';

const ICON = { anomaly: AlertCircle, performance: BarChart3, opportunity: Lightbulb, risk: AlertTriangle, milestone: Target };
const SEV = {
  critical: { bar: 'bg-bad', icon: 'bg-bad-soft text-bad', label: 'Critical' },
  warning: { bar: 'bg-warn', icon: 'bg-warn-soft text-warn', label: 'Warning' },
  info: { bar: 'bg-info', icon: 'bg-info-soft text-info', label: 'Opportunity' },
  success: { bar: 'bg-good', icon: 'bg-good-soft text-good', label: 'Good news' },
};

export function Insights({ go, onUpload }: { go: (v: View, a?: string) => void; onUpload: () => void }) {
  const { model: m, dismissed, dismiss, restoreInsights, settings, visibleDocs } = useData();
  const { user } = useAuth();
  const ap = useActionPanel();
  const acted = new Set((settings.actions ?? []).map(a => a.insightId));
  const [show, setShow] = useState<'top' | 'all'>('top');
  const [openId, setOpenId] = useState<string | null>(null);
  const active = m.insights.filter(i => !dismissed.includes(i.id));
  const decisions = active.filter(i => i.severity === 'critical' || i.severity === 'warning');
  const shown = show === 'top' ? (decisions.length ? decisions : active).slice(0, 5) : active;
  const checks = useMemo(() => dataChecks(visibleDocs.filter(d => d.includeInDashboard && d.status === 'processed'), m), [visibleDocs, m]); const failed = checks.filter(c => c.level !== 'pass').length;
  const head = <PageHead eyebrow="Insights" title="What to do now" sub="The end of the line: every report and chart reduced to the few findings that need a decision. One finding, one number, one action, one owner." />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;
  const openActions = (settings.actions ?? []).filter(a => a.status !== 'done').length;

  return <>
    {head}<SampleBanner onUpload={onUpload} />
    <section className="card !py-3 flex items-center gap-2 flex-wrap text-[13px]" id="precision-funnel" aria-label="From data to decisions">
      <button className="chip !h-8 hover:!bg-accent-soft" onClick={() => go('reports')}><b className="num">{m.data.totals.rows.toLocaleString('en-US')}</b>&nbsp;rows in {m.data.sources.length} sources</button><ArrowRight size={14} className="text-faint" />
      <button className="chip !h-8 hover:!bg-accent-soft" onClick={() => go('analytics')}><b className="num">{m.data.relations.length}</b>&nbsp;joins analysed</button><ArrowRight size={14} className="text-faint" />
      <span className="chip chip-accent !h-8"><b className="num">{active.length}</b>&nbsp;insights</span><ArrowRight size={14} className="text-faint" />
      <span className="chip chip-bad !h-8"><b className="num">{decisions.length}</b>&nbsp;need a decision</span><ArrowRight size={14} className="text-faint" />
      <button className="chip !h-8 hover:!bg-accent-soft" onClick={() => go('actions')}><b className="num">{openActions}</b>&nbsp;actions open</button>
      <button className={`chip !h-8 ml-auto ${failed ? 'chip-warn' : 'chip-good'}`} onClick={() => go('datamodel', 'checks')} title="Totals reconciled, formats, duplicates, coverage"><ShieldCheck size={13} />&nbsp;{failed ? `${failed} data check${failed > 1 ? 's' : ''} to review` : `${checks.length} data checks passed`}</button>
    </section>
    <div className="flex items-center gap-3 flex-wrap">
      <div className="seg" role="group" aria-label="Show"><button aria-pressed={show === 'top'} onClick={() => setShow('top')}>Decisions ({Math.min(5, decisions.length || active.length)})</button><button aria-pressed={show === 'all'} onClick={() => setShow('all')}>Everything ({active.length})</button></div>
      {dismissed.some(d => m.insights.some(i => i.id === d)) && <button className="btn btn-ghost !h-8 text-[12.5px]" onClick={restoreInsights}><RotateCcw size={14} /> Show {dismissed.filter(d => m.insights.some(i => i.id === d)).length} dismissed</button>}
      <span className="text-[12px] text-faint ml-auto">Ranked by severity; sudden changes first, then the most money at stake.</span>
    </div>
    {shown.length === 0 ? <div className="card"><Empty icon={<Sparkles size={18} />} title="Nothing needs a decision" body={active.length ? 'Switch to Everything to see opportunities and good news.' : 'Every insight has been dismissed. New ones appear when the data changes.'} /></div> :
      <ol className="grid gap-2.5" id="insight-list">{shown.map((i, n) => { const I = ICON[i.kind]; const s = SEV[i.severity]; const pb = playbook(i, m, settings, user?.fullName ?? 'Me'); const open = openId === i.id; const actionable = i.severity === 'critical' || i.severity === 'warning' || i.kind === 'opportunity';
        return <li key={i.id} className="card !p-0 overflow-hidden flex rise">
          <span className={`w-1 shrink-0 ${s.bar}`} />
          <div className="flex-1 px-4 py-3.5 grid gap-2.5 min-w-0">
            <div className="flex gap-3 items-start">
              <span className={`w-8 h-8 rounded-lg grid place-items-center shrink-0 text-[13px] font-semibold ${s.icon}`} title={s.label}>{show === 'top' ? n + 1 : <I size={16} />}</span>
              <h3 className="flex-1 min-w-0 text-[15.5px] font-semibold leading-snug pt-1">{i.title}</h3>
              {i.spark && i.spark.length > 1 && <span className="hidden md:block"><Spark data={i.spark} w={84} h={26} color={i.severity === 'critical' ? 'var(--bad)' : i.severity === 'warning' ? 'var(--warn)' : 'var(--accent)'} /></span>}
              {i.value && <div className="text-right shrink-0"><p className="text-[18px] font-semibold num leading-none">{i.value}</p><p className="text-[11px] text-faint mt-1">{i.metric}</p></div>}
              <button className="text-faint hover:text-ink p-1 -mr-1" onClick={() => dismiss(i.id)} aria-label={`Dismiss: ${i.title}`} title="Dismiss"><X size={15} /></button>
            </div>
            <div className="flex items-center gap-2 flex-wrap pl-11">
              <p className="flex-1 min-w-[240px] text-[13.5px]"><b className="font-semibold">Do:</b> {i.action} <span className="text-muted">· {pb.team.team} · by {nice(pb.due)}</span></p>
              {acted.has(i.id) && <span className="chip chip-good">started</span>}
              {actionable && <button className="btn btn-primary !h-8 text-[12.5px]" onClick={() => ap.send(i)} id={`send-${i.id}`} title={`Message ${pb.team.team}`}><Send size={13} /> Send</button>}
              <button className="btn !h-8 text-[12.5px]" onClick={() => ap.open(i)} id={`act-${i.id}`} title="Meeting, follow-ups, edit the message"><MoreHorizontal size={14} /> Actions</button>
              <button className="btn btn-ghost !h-8 !px-2 text-[12.5px]" onClick={() => setOpenId(open ? null : i.id)} aria-expanded={open} title="Evidence and calculation"><ChevronDown size={15} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} /></button>
            </div>
            {open && <div className="ml-11 rounded-lg bg-sunken px-3 py-2.5 grid gap-1.5 text-[13px]">
              <p>{i.body}</p>
              <p className="text-[12px] text-muted flex gap-1.5"><Calculator size={13} className="shrink-0 mt-0.5" /><span>{i.calc ?? `Computed from ${i.source}.`} Source: {i.source}{i.confidence ? ` · ${i.confidence} confidence` : ''}.</span></p>
              <button className="btn btn-ghost !h-7 justify-self-start text-[12px] !px-1.5" onClick={() => go(i.view as View, i.view === 'reports' ? (i.source === 'Invoices' ? 'finance' : i.source === 'Website analytics' ? 'website' : 'marketing') : i.view === 'analytics' ? (i.source === 'Customers' ? 'growth' : i.source === 'Revenue' ? 'forecast' : 'roi') : undefined)}>See the data behind it <ArrowRight size={13} /></button>
            </div>}
            <span className="sr-only">Owner: {(settings.teams ?? []).find(t => t.areas.includes(areaOf(i)))?.team ?? areaOf(i)}</span>
          </div>
        </li>; })}</ol>}
  </>;
}

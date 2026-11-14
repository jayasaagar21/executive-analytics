import { useState } from 'react';
import { AlertCircle, AlertTriangle, BarChart3, Lightbulb, Target, ArrowRight, X, RotateCcw, Sparkles } from 'lucide-react';
import { Empty, PageHead, Spark } from '../components/ui';
import { useData } from '../state/data';
import { NoData, SampleBanner } from './Dashboard';
import type { View } from '../components/Layout';
import { useActionPanel } from '../components/ActionPanel';
import { areaOf } from '../lib/actions';
import { Zap } from 'lucide-react';

const ICON = { anomaly: AlertCircle, performance: BarChart3, opportunity: Lightbulb, risk: AlertTriangle, milestone: Target };
const SEV = {
  critical: { bar: 'bg-bad', icon: 'bg-bad-soft text-bad', label: 'Critical' },
  warning: { bar: 'bg-warn', icon: 'bg-warn-soft text-warn', label: 'Warning' },
  info: { bar: 'bg-info', icon: 'bg-info-soft text-info', label: 'Opportunity' },
  success: { bar: 'bg-good', icon: 'bg-good-soft text-good', label: 'Good news' },
};

export function Insights({ go, onUpload }: { go: (v: View, a?: string) => void; onUpload: () => void }) {
  const { model: m, dismissed, dismiss, restoreInsights, settings } = useData();
  const ap = useActionPanel();
  const acted = new Set((settings.actions ?? []).map(a => a.insightId));
  const [kind, setKind] = useState<string>('all');
  const active = m.insights.filter(i => !dismissed.includes(i.id));
  const shown = kind === 'all' ? active : active.filter(i => i.kind === kind);
  const counts = { critical: active.filter(i => i.severity === 'critical').length, warning: active.filter(i => i.severity === 'warning').length };
  const head = <PageHead eyebrow="Insights" title="What needs a decision" sub="Found by scanning every source on its own and joined together. Each comes with the evidence, where it went wrong, who owns it, and one click to email them, book a meeting or add follow-ups."
    right={<div className="flex gap-2 flex-wrap">{counts.critical > 0 && <span className="chip chip-bad">{counts.critical} critical</span>}{counts.warning > 0 && <span className="chip chip-warn">{counts.warning} warning</span>}<span className="chip">{active.length} active</span></div>} />;
  if (!m.has.any) return <>{head}<NoData onUpload={onUpload} /></>;
  const kinds = ['all', ...new Set(m.insights.map(i => i.kind))];

  return <>
    {head}<SampleBanner onUpload={onUpload} />
    <div className="flex items-center gap-3 flex-wrap">
      <div className="seg" role="group" aria-label="Filter">{kinds.map(k => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1)}</button>)}</div>
      {dismissed.length > 0 && <button className="btn btn-ghost !h-8 text-[12.5px]" onClick={restoreInsights}><RotateCcw size={14} /> Show {dismissed.filter(d => m.insights.some(i => i.id === d)).length} dismissed</button>}
    </div>
    {shown.length === 0 ? <div className="card"><Empty icon={<Sparkles size={18} />} title="Nothing here" body={active.length ? 'No insights of this type right now.' : 'Every insight has been dismissed. New ones appear when the data changes.'} /></div> :
      <div className="grid gap-3">{shown.map(i => { const I = ICON[i.kind]; const s = SEV[i.severity];
        return <article key={i.id} className="card !p-0 overflow-hidden flex rise">
          <span className={`w-1 shrink-0 ${s.bar}`} />
          <div className="flex-1 p-5 grid gap-3 min-w-0">
            <div className="flex gap-3.5 items-start">
              <span className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${s.icon}`}><I size={18} /></span>
              <div className="flex-1 min-w-0 grid gap-1">
                <div className="flex items-center gap-2 flex-wrap text-[11.5px] text-faint"><span className="font-semibold uppercase tracking-[.08em]">{s.label}</span><span>·</span><span>{i.source}</span></div>
                <h3 className="text-[16px] font-semibold leading-snug">{i.title}</h3>
                <p className="text-muted text-[13.5px] max-w-[78ch]">{i.body}</p>
              </div>
              <button className="text-faint hover:text-ink p-1" onClick={() => dismiss(i.id)} aria-label={`Dismiss: ${i.title}`} title="Dismiss"><X size={16} /></button>
            </div>
            <div className="flex items-center gap-4 flex-wrap pl-[50px]">
              {i.metric && <div className="flex items-baseline gap-2"><span className="text-[12px] text-faint">{i.metric}</span><span className="text-[18px] font-semibold num">{i.value}</span></div>}
              {i.spark && i.spark.length > 1 && <Spark data={i.spark} w={120} h={30} color={i.severity === 'critical' ? 'var(--bad)' : i.severity === 'warning' ? 'var(--warn)' : 'var(--accent)'} />}
              <div className="flex-1" />
              {acted.has(i.id) && <span className="chip chip-good">action started</span>}
              <span className="text-[11.5px] text-faint hidden sm:inline">owner: {(settings.teams ?? []).find(t => t.areas.includes(areaOf(i)))?.team ?? areaOf(i)}</span>
              <button className="btn btn-primary !h-8 text-[12.5px]" onClick={() => ap.open(i)} id={`act-${i.id}`}><Zap size={14} /> Take action</button>
              <button className="btn !h-8 text-[12.5px]" onClick={() => go(i.view as View, i.view === 'reports' ? (i.source === 'Invoices' ? 'finance' : i.source === 'Website analytics' ? 'website' : 'marketing') : i.view === 'analytics' ? (i.source === 'Customers' ? 'growth' : i.source === 'Revenue' ? 'forecast' : 'roi') : undefined)}>See the data <ArrowRight size={14} /></button>
            </div>
            <div className="ml-[50px] rounded-lg bg-sunken px-3 py-2 text-[13px]"><b className="font-semibold">Next step:</b> {i.action}</div>
          </div>
        </article>; })}</div>}
  </>;
}

import { useMemo } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, ShieldCheck } from 'lucide-react';
import { Panel } from './ui';
import { useData } from '../state/data';
import { dataChecks } from '../lib/checks';

/** The trust panel: what was read, what was skipped, whether totals reconcile, what could not be compared. */
export function DataChecks() {
  const { visibleDocs, model } = useData();
  const checks = useMemo(() => dataChecks(visibleDocs.filter(d => d.includeInDashboard && d.status === 'processed'), model), [visibleDocs, model]);
  if (!checks.length) return null;
  const bad = checks.filter(c => c.level !== 'pass').length;
  return <Panel id="checks" title={<span className="flex items-center gap-2"><ShieldCheck size={16} /> Data checks</span>} sub="Recomputed from the rows every time the data changes. Figures elsewhere in the app can be trusted to the extent these pass." right={<span className={`chip ${bad ? 'chip-warn' : 'chip-good'}`}>{checks.length - bad} of {checks.length} passed</span>}>
    <ul className="grid gap-2">{checks.map(c => <li key={c.label} className="flex gap-3 items-start text-[13px]">
      {c.level === 'pass' ? <CheckCircle2 size={16} className="text-good shrink-0 mt-0.5" /> : c.level === 'warn' ? <AlertTriangle size={16} className="text-warn shrink-0 mt-0.5" /> : <XCircle size={16} className="text-bad shrink-0 mt-0.5" />}
      <span><b className="font-semibold">{c.label}.</b> <span className="text-muted">{c.detail}</span></span>
    </li>)}</ul>
  </Panel>;
}

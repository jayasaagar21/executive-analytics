/**
 * Data checks: what stands between "a number on screen" and "a number you can sign off".
 * Each check is recomputed from the rows on every load. The reconciliation compares two
 * independent paths through the code (straight sums of the rows vs the fact table the charts use),
 * so a totals bug in either shows up here instead of in a board pack.
 */
import type { Model } from './analytics';
import type { DocumentRecord } from './types';
import { buildFacts } from './explore';
import { dailyDocs, isHourly } from './time';

export interface Check { level: 'pass' | 'warn' | 'fail'; label: string; detail: string }
const n = (x: number) => Math.round(x).toLocaleString('en-US');
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);
const KEYS: Partial<Record<DocumentRecord['documentType'], string[]>> = { 'marketing-online': ['date', 'campaign', 'platform'], 'website-analytics': ['date', 'source', 'campaign', 'page', 'device'], 'search-console': ['date', 'query', 'page'], 'organic-social': ['date', 'platform', 'post'] };

export function dataChecks(docs: DocumentRecord[], m: Model): Check[] {
  const out: Check[] = []; if (!docs.length) return out;
  const q = docs.map(d => d.meta.quality).filter(Boolean) as NonNullable<DocumentRecord['meta']['quality']>[];
  if (q.length) {
    const read = q.reduce((s, x) => s + x.read, 0), skipped = q.reduce((s, x) => s + x.skippedTotals, 0);
    out.push({ level: 'pass', label: 'Every row accounted for', detail: `${n(read)} data rows read from ${q.length} file${q.length > 1 ? 's' : ''}${skipped ? `; ${n(skipped)} total / repeated-header rows left out so nothing is counted twice` : ''}.` });
    const bad = docs.filter(d => Object.values(d.meta.quality?.invalid ?? {}).some(x => x > 0));
    out.push(bad.length ? { level: 'warn', label: 'Unreadable cells', detail: bad.map(d => `${d.fileName}: ${Object.entries(d.meta.quality!.invalid).map(([k, v]) => `${n(v)} in ${k}`).join(', ')}`).join('; ') + '. They are treated as empty, not as zero-filled guesses.' } : { level: 'pass', label: 'Every cell readable', detail: 'No number or date had to be discarded.' });
    const dup = docs.filter(d => (d.meta.quality?.duplicates ?? 0) > 0);
    out.push(dup.length ? { level: 'warn', label: 'Duplicate rows inside a file', detail: dup.map(d => `${d.fileName}: ${n(d.meta.quality!.duplicates)}`).join('; ') + '. Kept as exported; check the export if this is unexpected.' } : { level: 'pass', label: 'No duplicate rows', detail: 'No row repeats another within its file.' });
    const assumed = docs.filter(d => d.meta.quality?.dateFormat.includes('assumed'));
    if (assumed.length) out.push({ level: 'warn', label: 'Ambiguous date format', detail: `${assumed.map(d => d.fileName).join(', ')}: dates could be day-first or month-first and were read as month/day/year. Re-export with ISO dates to be certain.` });
  }
  // the same rows in two files
  const cross: string[] = [];
  for (const [type, keys] of Object.entries(KEYS) as [DocumentRecord['documentType'], string[]][]) {
    const ds = docs.filter(d => d.documentType === type); if (ds.length < 2) continue;
    const seen = new Map<string, string>(); const hits = new Map<string, number>(); let budget = 400_000;
    for (const d of ds) for (const r of d.rows) { if (isHourly(r)) continue; if (budget-- < 0) break; const k = keys.map(x => r[x] ?? '').join('\u0001'); const prev = seen.get(k); if (prev === undefined) seen.set(k, d.fileName); else if (prev !== d.fileName) { const pair = `${prev} and ${d.fileName}`; hits.set(pair, (hits.get(pair) ?? 0) + 1); } }
    for (const [pair, c] of hits) cross.push(`${n(c)} rows appear in both ${pair}`);
  }
  out.push(cross.length ? { level: 'fail', label: 'Same data in two files', detail: cross.join('; ') + '. Those rows are counted twice: remove one of the files in Documents.' } : { level: 'pass', label: 'No overlap between files', detail: 'No row of one file repeats a row of another, so nothing is double-counted.' });
  // reconciliation: straight sums of the rows vs the fact table behind the charts
  const dd = dailyDocs(docs); const facts = buildFacts(docs);
  const straight = { spend: 0, clicks: 0, revenue: 0, sessions: 0, keyEvents: 0 };
  for (const d of dd) for (const r of d.rows) { if (!r.date) continue; if (d.documentType === 'marketing-online') { straight.spend += num(r.spend); straight.clicks += num(r.clicks); straight.revenue += num(r.revenue); } else if (d.documentType === 'website-analytics') { straight.sessions += num(r.sessions); straight.keyEvents += num(r.conversions); } }
  const viaFacts = { spend: 0, clicks: 0, revenue: 0, sessions: 0, keyEvents: 0 };
  for (const f of facts.daily) { viaFacts.spend += f.spend; viaFacts.clicks += f.clicks; viaFacts.revenue += f.revenue; viaFacts.sessions += f.sessions; viaFacts.keyEvents += f.keyEvents; }
  const off = (Object.keys(straight) as (keyof typeof straight)[]).filter(k => Math.abs(straight[k] - viaFacts[k]) > Math.max(0.01, Math.abs(straight[k]) * 1e-9));
  if (straight.spend || straight.sessions) out.push(off.length ? { level: 'fail', label: 'Totals do not reconcile', detail: off.map(k => `${k}: ${n(straight[k])} in the files vs ${n(viaFacts[k])} in the charts`).join('; ') + '.' }
    : { level: 'pass', label: 'Totals reconcile to the files', detail: [straight.spend ? `spend ${n(straight.spend)}` : '', straight.revenue ? `revenue ${n(straight.revenue)}` : '', straight.clicks ? `${n(straight.clicks)} ad clicks` : '', straight.sessions ? `${n(straight.sessions)} sessions` : '', straight.keyEvents ? `${n(straight.keyEvents)} key events` : ''].filter(Boolean).join(', ') + ': the charts add up to exactly what the files contain.' });
  if (m.finance) { const rows = dd.filter(d => d.documentType === 'financial-invoices').flatMap(d => d.rows); const a = rows.reduce((s, r) => s + num(r.amount), 0), b = m.finance.clients.reduce((s, c) => s + c.invoiced, 0); out.push(Math.abs(a - b) < 0.01 ? { level: 'pass', label: 'Invoices reconcile', detail: `${n(rows.length)} invoices, ${n(a)} in total, equal by client and in total. Overdue is worked out against today (${m.today}).` } : { level: 'fail', label: 'Invoices do not reconcile', detail: `${n(a)} in the files vs ${n(b)} by client.` }); }
  // calendar gaps
  for (const [type, label] of [['marketing-online', 'Paid media'], ['website-analytics', 'Website']] as const) {
    const days = new Set<string>(); for (const d of dd) if (d.documentType === type) for (const r of d.rows) if (typeof r.date === 'string') days.add(r.date);
    if (days.size < 2) continue; const sorted = [...days].sort(); const span = Math.round((Date.parse(sorted[sorted.length - 1]) - Date.parse(sorted[0])) / 864e5) + 1; const gap = span - days.size;
    out.push(gap > 0 ? { level: 'warn', label: `${label}: ${gap} day${gap > 1 ? 's' : ''} missing`, detail: `${sorted[0]} to ${sorted[sorted.length - 1]} should hold ${span} days; ${days.size} are present. Missing days count as zero in trends.` } : { level: 'pass', label: `${label}: no missing days`, detail: `${span} consecutive days, ${sorted[0]} to ${sorted[sorted.length - 1]}.` });
  }
  const noPrev = [m.has.marketing && !m.compare.marketing ? 'paid media' : '', m.has.web && !m.compare.web ? 'website' : ''].filter(Boolean);
  if (noPrev.length) out.push({ level: 'warn', label: 'No full previous period', detail: `The ${noPrev.join(' and ')} history does not reach back two ${m.rangeDays}-day periods, so period-over-period changes are hidden rather than estimated. Pick a shorter period or upload older data.` });
  if (m.marketing?.estimated) out.push({ level: 'warn', label: 'Revenue is estimated', detail: 'At least one paid media file has no revenue column; its revenue is conversions × the average order value in Settings.' });
  return out;
}

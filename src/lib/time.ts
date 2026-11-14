/**
 * Time handling shared by every screen.
 * - Hourly exports and daily exports of the same source can be uploaded together. Day-level
 *   views use the daily rows; hourly rows only fill days the daily files don't cover (rolled up),
 *   so nothing is counted twice. Hour-level views use the hourly rows.
 * - Buckets: hour · day · week (Monday start) · month.
 */
import type { DocumentRecord, Row } from './types';
import { NUMERIC } from './parser';

export type Grain = 'hour' | 'day' | 'week' | 'month';
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
export const isHourly = (r: Row) => typeof r.hour === 'number';
const RATIO = new Set(['ctr', 'cpa', 'roi', 'bounceRate', 'avgDuration', 'position']);
const dayOf = (r: Row) => str(r.date ?? r.issueDate).slice(0, 10);

/** Docs as the day-level engine should see them: hourly rows dropped where daily rows exist, rolled up elsewhere. */
export function dailyDocs(docs: DocumentRecord[]): DocumentRecord[] {
  const covered = new Map<string, Set<string>>();
  for (const d of docs) for (const r of d.rows) if (!isHourly(r)) { let s = covered.get(d.documentType); if (!s) covered.set(d.documentType, (s = new Set())); s.add(dayOf(r)); }
  const out: DocumentRecord[] = [];
  for (const d of docs) {
    if (!d.rows.some(isHourly)) { out.push(d); continue; }
    const cov = covered.get(d.documentType) ?? new Set<string>();
    const keep: Row[] = [], roll = new Map<string, Row>();
    for (const r of d.rows) {
      if (!isHourly(r)) { keep.push(r); continue; }
      if (cov.has(dayOf(r))) continue;
      const dims = Object.keys(r).filter(k => k !== 'hour' && !NUMERIC.has(k)).sort();
      const key = dims.map(k => str(r[k])).join('|');
      const acc = roll.get(key);
      if (!acc) { const c: Row = { ...r }; delete c.hour; for (const k of RATIO) delete c[k]; roll.set(key, c); }
      else for (const k of Object.keys(r)) if (NUMERIC.has(k) && !RATIO.has(k) && typeof r[k] === 'number') acc[k] = (typeof acc[k] === 'number' ? (acc[k] as number) : 0) + (r[k] as number);
    }
    const rows = [...keep, ...roll.values()];
    if (rows.length) out.push({ ...d, rows });
  }
  return out;
}

export function bucketOf(date: string, hour: number | null, grain: Grain): string {
  if (grain === 'hour') return `${date}T${String(hour ?? 0).padStart(2, '0')}`;
  if (grain === 'day') return date;
  if (grain === 'month') return date.slice(0, 7);
  const d = new Date(date + 'T00:00:00Z'); const dow = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - dow * 864e5).toISOString().slice(0, 10);
}
export function bucketLabel(key: string, grain: Grain, long = false) {
  const opt = (o: Intl.DateTimeFormatOptions) => ({ ...o, timeZone: 'UTC' });
  if (grain === 'hour') { const d = new Date(key.slice(0, 10) + 'T00:00:00Z'); const h = +key.slice(11, 13); return `${d.toLocaleDateString('en-US', opt({ month: 'short', day: 'numeric' }))} ${h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : h - 12 + 'p'}`; }
  if (grain === 'month') return new Date(key + '-01T00:00:00Z').toLocaleDateString('en-US', opt({ month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit' }));
  const d = new Date(key + 'T00:00:00Z');
  if (grain === 'week') return (long ? 'Week of ' : 'Wk ') + d.toLocaleDateString('en-US', opt({ month: 'short', day: 'numeric' }));
  return d.toLocaleDateString('en-US', opt(long ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' }));
}
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const fmtDay = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * File → clean rows.
 *  - CSV is read by our own single-pass reader (csv.ts); Excel by SheetJS with raw cell values.
 *  - Columns are matched to fields by alias: exact header matches first for every field, then
 *    whole-word matches, so "Paid Date" can never be taken for an "ID" and "Cost / conv." never for "Cost".
 *  - Number and date formats are decided once per file from all the values (1.234,56 vs 1,234.56;
 *    day-first vs month-first), never per cell, and never through the machine's time zone.
 *  - Every file gets a quality report: rows read / kept / skipped, unreadable cells per column,
 *    duplicate rows, the formats that were detected, and a content fingerprint.
 *  - Very large exports are rolled up to the grain the model uses (same totals, far fewer rows).
 */
import * as XLSX from 'xlsx';
import type { DocumentMeta, DocumentType, Row } from './types';
import { saveFile } from './claude';
import { decodeText, parseCsv } from './csv';

/** Header aliases per document type, most specific first. */
const MAPPINGS: Record<DocumentType, Record<string, string[]>> = {
  'marketing-online': {
    hour: ['hour', 'hour of day'],
    campaign: ['campaign name', 'campaign', 'ad set name', 'ad group', 'ad name', 'name'],
    platform: ['platform', 'network', 'publisher platform', 'channel', 'source'],
    date: ['date', 'day', 'reporting starts', 'period', 'week'],
    impressions: ['impressions', 'impr', 'views', 'reach'],
    clicks: ['clicks', 'link clicks', 'clicks all', 'click'],
    spend: ['spend', 'cost', 'amount spent', 'spent'],
    conversions: ['conversions', 'conv', 'results', 'purchases', 'leads', 'key events'],
    revenue: ['revenue', 'conversion value', 'conv value', 'purchase value', 'purchases conversion value', 'total conversion value', 'sales'],
    ctr: ['ctr', 'click through rate', 'click rate'],
    cpa: ['cpa', 'cost per acquisition', 'cost per result', 'cost per conversion', 'cost per conv', 'cost conv'],
    roi: ['roi', 'roas', 'return on ad spend', 'purchase roas'],
  },
  'organic-social': {
    date: ['date', 'publish time', 'published', 'post date', 'day'],
    platform: ['platform', 'network', 'channel', 'account'],
    postType: ['post type', 'format', 'media type', 'type'],
    post: ['post', 'title', 'caption', 'message'],
    impressions: ['impressions', 'views', 'impr'],
    reach: ['reach', 'accounts reached', 'unique reach'],
    engagements: ['engagements', 'interactions', 'total engagements', 'engagement'],
    clicks: ['link clicks', 'clicks', 'url clicks'],
    followers: ['followers gained', 'new followers', 'follows', 'followers'],
  },
  'search-console': {
    date: ['date', 'day'],
    query: ['query', 'top queries', 'search query', 'keyword'],
    page: ['page', 'landing page', 'top pages', 'url'],
    clicks: ['clicks'],
    impressions: ['impressions'],
    ctr: ['ctr', 'click through rate'],
    position: ['position', 'average position', 'avg position'],
  },
  'financial-invoices': {
    invoiceNumber: ['invoice number', 'invoice #', 'invoice no', 'invoice id', 'invoice', 'id'],
    client: ['client', 'client name', 'customer', 'customer name', 'company', 'account'],
    amount: ['amount', 'invoice amount', 'total', 'amount due', 'value'],
    issueDate: ['issue date', 'invoice date', 'date', 'created'],
    dueDate: ['due date', 'payment due', 'due'],
    paidDate: ['paid date', 'payment date', 'paid on', 'date paid'],
    status: ['status', 'payment status', 'state'],
  },
  'website-analytics': {
    hour: ['hour', 'hour of day'],
    date: ['date', 'day', 'date hour', 'period'],
    page: ['landing page', 'page path', 'page', 'page path and screen class', 'url'],
    source: ['source medium', 'session source medium', 'source', 'session source', 'traffic source', 'channel', 'session default channel group', 'medium'],
    device: ['device', 'device type', 'device category'],
    sessions: ['sessions', 'visits'],
    users: ['users', 'total users', 'active users', 'unique visitors', 'unique users'],
    pageviews: ['pageviews', 'page views', 'views'],
    bounceRate: ['bounce rate', 'bounce %', 'bounce'],
    avgDuration: ['avg session duration', 'average session duration', 'average engagement time', 'avg engagement time', 'avg time', 'time on page', 'session duration', 'duration'],
    conversions: ['conversions', 'key events', 'goal completions', 'signups', 'transactions'],
    campaign: ['session campaign', 'utm campaign', 'campaign name', 'campaign'],
  },
  'customer-data': {
    customerId: ['customer id', 'user id', 'client id', 'account id', 'id'],
    name: ['name', 'customer name', 'company', 'company name', 'full name', 'account'],
    segment: ['segment', 'tier', 'plan', 'type'],
    totalSpent: ['total spent', 'lifetime value', 'ltv', 'total revenue', 'revenue', 'spent'],
    orderCount: ['order count', 'orders', 'purchases', 'transactions'],
    firstPurchase: ['first purchase', 'signup date', 'created', 'joined', 'start date', 'first order'],
    lastPurchase: ['last purchase', 'last order', 'latest purchase', 'last active'],
    status: ['status', 'customer status', 'state'],
  },
};

export const NUMERIC = new Set(['reach', 'engagements', 'followers', 'position', 'impressions', 'clicks', 'spend', 'conversions', 'revenue', 'ctr', 'cpa', 'roi', 'amount', 'sessions', 'users', 'pageviews', 'bounceRate', 'avgDuration', 'totalSpent', 'orderCount']);
const DATES = new Set(['date', 'issueDate', 'dueDate', 'paidDate', 'firstPurchase', 'lastPurchase']);
const RATIO_KEYS = new Set(['ctr', 'cpa', 'roi', 'bounceRate', 'avgDuration', 'position']);
const RATIO_WORDS = new Set(['per', 'rate', 'avg', 'average', 'pct', 'percent', '%', 'share']);
const REQUIRED: Record<DocumentType, string[]> = { 'marketing-online': ['spend'], 'organic-social': ['engagements'], 'website-analytics': ['sessions'], 'search-console': ['position'], 'financial-invoices': ['amount'], 'customer-data': ['totalSpent'] };

const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9%#]+/g, ' ').trim().split(' ').filter(Boolean);
const contains = (hay: string[], needle: string[]) => { for (let i = 0; i + needle.length <= hay.length; i++) { let ok = true; for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) { ok = false; break; } if (ok) return true; } return false; };

export function mapColumns(headers: string[], type: DocumentType) {
  const h = headers.map(tokens), flat = h.map(t => t.join(' '));
  const used = new Set<number>(); const map: Record<string, number> = {};
  const entries = Object.entries(MAPPINGS[type]).map(([k, al]) => [k, al.map(tokens)] as const);
  // 1 · exact header matches, for every field, before anything looser
  for (const [key, aliases] of entries) for (const a of aliases) { const i = flat.findIndex((x, n) => !used.has(n) && x === a.join(' ')); if (i >= 0) { map[key] = i; used.add(i); break; } }
  // 2 · whole-word matches; a ratio-looking header ("Cost per result") can only fill a ratio field
  for (const [key, aliases] of entries) {
    if (map[key] !== undefined) continue;
    for (const a of aliases) {
      const aliasRatio = a.some(t => RATIO_WORDS.has(t));
      const i = h.findIndex((x, n) => !used.has(n) && x.length > 0 && contains(x, a) && (!x.some(t => RATIO_WORDS.has(t)) || aliasRatio || RATIO_KEYS.has(key)));
      if (i >= 0) { map[key] = i; used.add(i); break; }
    }
  }
  return map;
}

/** Pick the document type whose columns match best; the required column must be there. */
export function detectType(headers: string[]): DocumentType {
  let best: DocumentType = 'marketing-online', score = -1;
  for (const t of Object.keys(MAPPINGS) as DocumentType[]) {
    const m = mapColumns(headers, t);
    const s = Object.keys(m).length / Object.keys(MAPPINGS[t]).length + (REQUIRED[t].every(k => m[k] !== undefined) ? 1 : 0);
    if (s > score) { score = s; best = t; }
  }
  return best;
}

/* ─────────────── numbers ─────────────── */
const EMPTY = /^(-|–|—|n\/a|na|null|nan|none|\(not set\)|#n\/a|#div\/0!)?$/i;
/** true when the file writes decimals with a comma ("1.234,56"). Decided from all numeric cells. */
export function detectEuro(samples: string[]): boolean {
  let eu = 0, us = 0;
  for (const raw of samples) {
    const s = raw.replace(/[^\d.,]/g, ''); if (!s) continue;
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d+,\d{1,2}$/.test(s) || /^\d{1,3}(\.\d{3}){2,}$/.test(s)) eu++;
    else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s) || /^\d+\.\d{1,2}$/.test(s) || /\.\d{4,}$/.test(s) || /^\d{1,3}(,\d{3}){2,}$/.test(s)) us++;
  }
  return eu > us;
}
export function toNumber(v: unknown, euro = false): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'boolean') return null;
  let s = String(v).replace(/[\s  ']/g, '');
  if (EMPTY.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /^[-−]/.test(s) || /[-−]$/.test(s);
  s = s.replace(/^[(\-−+]+/, '').replace(/[)\-−]+$/, '').replace(/^[^\d.,]+/, '');
  const m = s.match(/^([\d.,]+(?:e[+-]?\d+)?)([a-z%$€£₹]*)$/i); if (!m) return null;
  let body = m[1]; const suf = m[2].toLowerCase();
  body = euro ? body.replace(/\./g, '').replace(',', '.') : body.replace(/,/g, '');
  const n = Number(body); if (!isFinite(n)) return null;
  const mult = suf === 'k' ? 1e3 : suf === 'm' || suf === 'mn' ? 1e6 : suf === 'b' || suf === 'bn' ? 1e9 : 1;
  return (neg ? -n : n) * mult;
}
/** "00:03:25", "3m 25s", "205" → seconds */
function toSeconds(v: unknown, euro: boolean): number | null {
  if (typeof v === 'string') {
    const c = v.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.\d+)?$/); if (c) return (+(c[1] ?? 0)) * 3600 + +c[2] * 60 + +c[3];
    const w = v.trim().match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/i); if (w && (w[1] || w[2] || w[3])) return +(w[1] ?? 0) * 3600 + +(w[2] ?? 0) * 60 + +(w[3] ?? 0);
  }
  return toNumber(v, euro);
}

/* ─────────────── dates (never through the local time zone) ─────────────── */
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);
const ymd = (y: number, m: number, d: number) => { if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null; const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${p2(m)}-${p2(d)}` : null; };
const yy = (s: string) => (s.length === 2 ? (+s < 70 ? 2000 + +s : 1900 + +s) : +s);
function hourIn(s: string): number | null { const m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i) ?? s.match(/\b(\d{1,2})()\s*(am|pm)\b/i); if (!m) return null; let h = +m[1]; const ap = m[3]?.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return h >= 0 && h < 24 ? h : null; }
export type DateOrder = 'MDY' | 'DMY';
export function parseDateText(raw: string, order: DateOrder): { date: string; hour: number | null } | null {
  const s = raw.trim().replace(/^[a-z]{3,9},?\s+(?=\d|[a-z]{3})/i, x => (MON.includes(x.slice(0, 3).toLowerCase()) ? x : '')); if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ,]+(.*))?$/);
  if (m) { const d = ymd(+m[1], +m[2], +m[3]); return d ? { date: d, hour: m[4] ? hourIn(m[4]) : null } : null; }
  m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?$/);
  if (m) { const d = ymd(+m[1], +m[2], +m[3]); return d ? { date: d, hour: m[4] !== undefined && +m[4] < 24 ? +m[4] : null } : null; }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:[T ,]+(.*))?$/);
  if (m) { const a = +m[1], b = +m[2]; const d = order === 'DMY' ? ymd(yy(m[3]), b, a) : ymd(yy(m[3]), a, b); return d ? { date: d, hour: m[4] ? hourIn(m[4]) : null } : null; }
  m = s.match(/^([a-z]{3})[a-z]*\.?[ -](\d{1,2})(?:st|nd|rd|th)?,?[ -](\d{4}|\d{2})(?:[T ,]+(.*))?$/i);
  if (m && MON.includes(m[1].toLowerCase())) { const d = ymd(yy(m[3]), MON.indexOf(m[1].toLowerCase()) + 1, +m[2]); return d ? { date: d, hour: m[4] ? hourIn(m[4]) : null } : null; }
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z]{3})[a-z]*\.?,?[ -](\d{4}|\d{2})(?:[T ,]+(.*))?$/i);
  if (m && MON.includes(m[2].toLowerCase())) { const d = ymd(yy(m[3]), MON.indexOf(m[2].toLowerCase()) + 1, +m[1]); return d ? { date: d, hour: m[4] ? hourIn(m[4]) : null } : null; }
  m = s.match(/^([a-z]{3})[a-z]*\.?[ -](\d{4})$/i);
  if (m && MON.includes(m[1].toLowerCase())) { const d = ymd(+m[2], MON.indexOf(m[1].toLowerCase()) + 1, 1); return d ? { date: d, hour: null } : null; }
  m = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) { const d = ymd(+m[1], +m[2], 1); return d ? { date: d, hour: null } : null; }
  return null;
}
function parseDateCell(v: unknown, order: DateOrder, date1904: boolean): { date: string; hour: number | null } | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : { date: `${v.getFullYear()}-${p2(v.getMonth() + 1)}-${p2(v.getDate())}`, hour: null };
  if (typeof v === 'number') {
    if (v >= 19000101 && v <= 22001231 && Number.isInteger(v)) return parseDateText(String(v), order);
    if (v >= 1900010100 && v <= 2200123123 && Number.isInteger(v)) return parseDateText(String(v), order);
    if (v > 59 && v < 110000) { const t = new Date((date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + Math.floor(v + 1e-9) * 864e5); const iso = ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); // Excel serial day → calendar date, no time zone involved
      return iso ? { date: iso, hour: v % 1 > 1e-6 ? Math.min(23, Math.floor((v % 1) * 24 + 1e-6)) : null } : null; }
    return null;
  }
  return parseDateText(String(v), order);
}
/** Day-first or month-first? Any value above 12 settles it; otherwise the reading whose dates run in order wins. */
export function detectDateOrder(samples: string[]): { order: DateOrder; ambiguous: boolean } {
  let dmy = 0, mdy = 0; const amb: [number, number][] = [];
  for (const s of samples) { const m = s.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (!m) continue; const a = +m[1], b = +m[2]; if (a > 12 && b <= 12) dmy++; else if (b > 12 && a <= 12) mdy++; else amb.push([a, b]); }
  if (dmy !== mdy) return { order: dmy > mdy ? 'DMY' : 'MDY', ambiguous: false };
  if (amb.length < 2) return { order: 'MDY', ambiguous: amb.length > 0 };
  // exports are sorted by date: the right reading changes the *day* from row to row, not the month
  let stepA = 0, stepB = 0; for (let i = 1; i < amb.length; i++) { if (amb[i][0] !== amb[i - 1][0]) stepA++; if (amb[i][1] !== amb[i - 1][1]) stepB++; }
  return stepA === stepB ? { order: 'MDY', ambiguous: true } : { order: stepA > stepB ? 'DMY' : 'MDY', ambiguous: false };
}

/** 14, "14", "14:00", "2 PM" → 0..23 */
function toHour(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v >= 0 && v < 24 ? (v > 0 && v < 1 ? Math.floor(v * 24 + 1e-6) : Math.floor(v)) : v > 2000000000 ? v % 100 : null;
  const s = String(v).trim().toLowerCase();
  if (/^\d{10}$/.test(s)) return +s.slice(8) < 24 ? +s.slice(8) : null;
  const h = hourIn(s); if (h !== null) return h;
  const m = s.match(/^(\d{1,2})$/); return m && +m[1] < 24 ? +m[1] : null;
}

function derive(r: Row, type: DocumentType, aov: number, hasRevenue: boolean) {
  const n = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : null);
  if (type === 'marketing-online') {
    const imp = n('impressions'), clk = n('clicks'), sp = n('spend'), cv = n('conversions');
    if (n('ctr') === null && imp && clk !== null) r.ctr = +((clk / imp) * 100).toFixed(2);
    if (n('cpa') === null && sp !== null && cv) r.cpa = +(sp / cv).toFixed(2);
    if (!hasRevenue && cv !== null) { r.revenue = Math.round(cv * aov); r.revenueEstimated = 1; }
    const rev = n('revenue');
    if (n('roi') === null && rev !== null && sp) r.roi = +(((rev - sp) / sp) * 100).toFixed(1);
    if (!r.platform) r.platform = 'Other';
  }
  if (type === 'financial-invoices') {
    // only what the file says; "overdue" and days late are worked out against today's date when the model is built
    const st = String(r.status ?? '').toLowerCase();
    r.status = (st.includes('paid') && !/unpaid|not paid|partially/.test(st)) || (!st && r.paidDate) || (r.paidDate && !/overdue|late|unpaid|open|pending|sent/.test(st)) ? 'paid' : /overdue|late|past due/.test(st) ? 'overdue' : 'pending';
    r.daysOutstanding = 0;
  }
  if (type === 'organic-social' && !r.platform) r.platform = 'Other';
  return r;
}

/** Merge rows that share every dimension: sums add up, rates are weighted. Totals are unchanged. */
function rollUp(rows: Row[], type: DocumentType): Row[] {
  const weightOf: Record<string, string> = { bounceRate: 'sessions', avgDuration: 'sessions', position: 'impressions' };
  const dims = [...new Set(rows.slice(0, 500).flatMap(r => Object.keys(r)))].filter(k => !NUMERIC.has(k) && k !== 'revenueEstimated').sort();
  const acc = new Map<string, { r: Row; w: Record<string, [number, number]> }>();
  for (const r of rows) {
    let key = ''; for (const d of dims) key += (r[d] ?? '') + '\u0001';
    let a = acc.get(key);
    if (!a) { a = { r: { ...r }, w: {} }; for (const k of Object.keys(weightOf)) if (typeof r[k] === 'number') { const w = typeof r[weightOf[k]] === 'number' ? (r[weightOf[k]] as number) : 0; a.w[k] = [(r[k] as number) * w, w]; } acc.set(key, a); continue; }
    for (const k of Object.keys(r)) {
      const v = r[k]; if (typeof v !== 'number' || !NUMERIC.has(k)) continue;
      if (weightOf[k]) { const w = typeof r[weightOf[k]] === 'number' ? (r[weightOf[k]] as number) : 0; const x = a.w[k] ?? (a.w[k] = [0, 0]); x[0] += v * w; x[1] += w; }
      else if (!RATIO_KEYS.has(k)) a.r[k] = (typeof a.r[k] === 'number' ? (a.r[k] as number) : 0) + v;
    }
  }
  const out: Row[] = [];
  for (const { r, w } of acc.values()) {
    for (const k of Object.keys(w)) if (w[k][1] > 0) r[k] = +(w[k][0] / w[k][1]).toFixed(4);
    if (type === 'marketing-online') { delete r.ctr; delete r.cpa; delete r.roi; const imp = r.impressions as number, clk = r.clicks as number, sp = r.spend as number, cv = r.conversions as number, rev = r.revenue as number; if (imp && typeof clk === 'number') r.ctr = +((clk / imp) * 100).toFixed(2); if (cv && typeof sp === 'number') r.cpa = +(sp / cv).toFixed(2); if (sp && typeof rev === 'number') r.roi = +(((rev - sp) / sp) * 100).toFixed(1); }
    if (type === 'search-console') { const imp = r.impressions as number, clk = r.clicks as number; if (imp && typeof clk === 'number') r.ctr = +((clk / imp) * 100).toFixed(2); }
    out.push(r);
  }
  return out;
}
export const ROLLUP_ABOVE = 50_000;

function fingerprint(rows: Row[], totals: Record<string, number>) {
  let h = 0x811c9dc5; const eat = (s: string) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } };
  eat(rows.length + '|' + Object.entries(totals).map(([k, v]) => k + Math.round(v * 100)).join('|'));
  const step = Math.max(1, Math.floor(rows.length / 2000)); for (let i = 0; i < rows.length; i += step) eat(JSON.stringify(rows[i]));
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface ParseResult { type: DocumentType; rows: Row[]; meta: DocumentMeta; warnings: string[] }

/** Pure: bytes in, rows out. Runs in a worker in the browser and directly in tests. */
export function parseBuffer(buf: ArrayBuffer, fileName: string, forced: DocumentType | 'auto', aov = 150): ParseResult {
  const warnings: string[] = [];
  let grid: unknown[][]; let date1904 = false; let semicolon = false;
  if (/\.(csv|tsv|txt)$/i.test(fileName)) { const text = decodeText(buf); semicolon = /^[^\n,]*;/.test(text.slice(0, 2000)); grid = parseCsv(text); }
  else {
    const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]]; if (!ws) throw new Error('The file has no sheets.');
    date1904 = !!wb.Workbook?.WBProps?.date1904;
    if (wb.SheetNames.length > 1) warnings.push(`Only the first sheet (“${wb.SheetNames[0]}”) was read; ${wb.SheetNames.length - 1} other sheet${wb.SheetNames.length > 2 ? 's were' : ' was'} ignored.`);
    grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, raw: true });
  }
  const filled = (r: unknown[]) => { let n = 0; for (const c of r) if (c !== null && c !== undefined && String(c).trim() !== '') n++; return n; };
  // the header is the first row with at least two filled cells that maps onto some known type better than a title row would
  let headerRow = -1;
  for (let i = 0; i < Math.min(grid.length, 40); i++) { if (filled(grid[i]) < 2) continue; const hs = grid[i].map(c => String(c ?? '')); const t = forced === 'auto' ? detectType(hs) : forced; if (REQUIRED[t].every(k => mapColumns(hs, t)[k] !== undefined)) { headerRow = i; break; } if (headerRow < 0) headerRow = i; }
  if (headerRow < 0) throw new Error('The file is empty or has fewer than two columns.');
  const headers = grid[headerRow].map(h => String(h ?? '').trim());
  const type = forced === 'auto' ? detectType(headers) : forced;
  const map = mapColumns(headers, type);
  const missing = REQUIRED[type].filter(k => map[k] === undefined);
  if (missing.length) throw new Error(`This doesn't look like a ${type.replace('-', ' ')} file: no column for ${missing.join(', ')}. Found: ${headers.filter(Boolean).slice(0, 8).join(', ')}.`);
  const body = grid.length - headerRow - 1;
  const cols = Object.entries(map);
  // formats, decided once from the data
  const sample = (idx: number, max = 4000) => { const out: string[] = []; const step = Math.max(1, Math.floor(body / max)); for (let i = headerRow + 1; i < grid.length; i += step) { const v = grid[i]?.[idx]; if (typeof v === 'string' && v.trim()) out.push(v); } return out; };
  const numSamples = cols.filter(([k]) => NUMERIC.has(k)).flatMap(([, i]) => sample(i, 1500));
  const euro = numSamples.length ? detectEuro(numSamples) || (semicolon && !numSamples.some(s => /\d\.\d{1,2}$/.test(s.trim())) && numSamples.some(s => /\d,\d{1,2}$/.test(s.trim()))) : false;
  const dateSamples = cols.filter(([k]) => DATES.has(k)).flatMap(([, i]) => sample(i));
  const order = detectDateOrder(dateSamples);
  if (order.ambiguous) warnings.push('Dates such as 03/04/2026 could be day-first or month-first; they were read as month/day/year. Export with ISO dates (2026-03-04) to be certain.');
  const pctSign: Record<string, boolean> = {}; for (const [k, i] of cols) if (k === 'ctr' || k === 'bounceRate') pctSign[k] = sample(i, 200).some(s => s.includes('%'));

  const rows: Row[] = []; const invalid: Record<string, number> = {}; let skippedTotals = 0, skippedBlank = 0, repeatedHeaders = 0;
  const bad = (k: string) => { invalid[k] = (invalid[k] ?? 0) + 1; };
  const headKey = headers.join('\u0001').toLowerCase();
  for (let gi = headerRow + 1; gi < grid.length; gi++) {
    const raw = grid[gi];
    if (!raw || filled(raw) === 0) { skippedBlank++; continue; }
    if (raw.length === headers.length && raw.map(c => String(c ?? '').trim()).join('\u0001').toLowerCase() === headKey) { repeatedHeaders++; continue; }
    const r: Row = {}; let hourFromDate: number | null = null;
    for (const [k, i] of cols) {
      const v = raw[i]; const blank = v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
      if (k === 'hour') { const h = toHour(v); if (h !== null) r.hour = h; else if (!blank) bad(k); }
      else if (DATES.has(k)) { const d = parseDateCell(v, order.order, date1904); if (d) { r[k] = d.date; if (k === 'date' && d.hour !== null) hourFromDate = d.hour; } else { r[k] = null; if (!blank && !EMPTY.test(String(v).trim())) bad(k); } }
      else if (NUMERIC.has(k)) { const x = k === 'avgDuration' ? toSeconds(v, euro) : toNumber(v, euro); r[k] = x; if (x === null && !blank && !EMPTY.test(String(v).trim())) bad(k); }
      else r[k] = blank ? null : String(v).trim();
    }
    if (r.hour === undefined && map.hour === undefined && hourFromDate !== null) r.hour = hourFromDate;
    // footer totals: "Total" / "Grand total" / "Sum" in the first filled cell or in a label column
    let first: unknown = null; for (const c of raw) if (c !== null && c !== undefined && String(c).trim() !== '') { first = c; break; }
    if ([first, r.campaign, r.client, r.name, r.page, r.query].some(v => typeof v === 'string' && /^(total|grand total|sum|totals|subtotal)\b/i.test(v.trim()))) { skippedTotals++; continue; }
    rows.push(r);
  }
  if (!rows.length) throw new Error('No data rows found under the header row.');
  // a rate written as a fraction (0.42) becomes a percentage (42), decided for the whole column
  for (const k of ['ctr', 'bounceRate']) if (map[k] !== undefined && !pctSign[k]) { let mx = 0; for (const r of rows) if (typeof r[k] === 'number' && (r[k] as number) > mx) mx = r[k] as number; if (mx > 0 && mx <= 1) for (const r of rows) if (typeof r[k] === 'number') r[k] = +((r[k] as number) * 100).toFixed(2); }
  const hasRevenue = map.revenue !== undefined;
  for (const r of rows) derive(r, type, aov, hasRevenue);

  // duplicate rows (identical in every mapped column)
  let duplicates = 0;
  if (rows.length <= 400_000) { const seen = new Set<string>(); for (const r of rows) { const k = JSON.stringify(r); if (seen.has(k)) duplicates++; else seen.add(k); } }
  const read = rows.length;
  let out = rows;
  if (read > ROLLUP_ABOVE && (type === 'marketing-online' || type === 'website-analytics' || type === 'search-console')) { out = rollUp(rows, type); if (out.length < read) warnings.push(`${read.toLocaleString('en-US')} rows rolled up to ${out.length.toLocaleString('en-US')} at the grain the reports use; every total is unchanged.`); else out = rows; }

  const unmapped = headers.filter((h, i) => h && !Object.values(map).includes(i));
  if (unmapped.length) warnings.push(`Ignored columns: ${unmapped.slice(0, 6).join(', ')}${unmapped.length > 6 ? '…' : ''}`);
  if (type === 'marketing-online' && !hasRevenue) warnings.push(`No revenue column: revenue estimated at ${aov} per conversion (change in Settings).`);
  const badCells = Object.entries(invalid).filter(([, n]) => n > 0);
  if (badCells.length) warnings.push(`Unreadable cells treated as empty: ${badCells.map(([k, n]) => `${n.toLocaleString('en-US')} in ${headers[map[k]]}`).join(', ')}.`);
  if (duplicates) warnings.push(`${duplicates.toLocaleString('en-US')} row${duplicates > 1 ? 's are exact duplicates' : ' is an exact duplicate'} of another row; ${duplicates > 1 ? 'they are' : 'it is'} kept, check the export.`);
  if (skippedTotals) warnings.push(`${skippedTotals} total row${skippedTotals > 1 ? 's' : ''} left out so nothing is counted twice.`);
  const dateKey = ['date', 'issueDate', 'lastPurchase'].find(k => map[k] !== undefined);
  let start = '', end = ''; if (dateKey) for (const r of out) { const d = r[dateKey]; if (typeof d !== 'string' || !d) continue; if (!start || d < start) start = d; if (d > end) end = d; }
  const totals: Record<string, number> = {};
  for (const k of ['spend', 'impressions', 'clicks', 'conversions', 'revenue', 'amount', 'sessions', 'totalSpent', 'engagements']) if (map[k] !== undefined || (k === 'revenue' && type === 'marketing-online')) { let s = 0; for (const r of out) if (typeof r[k] === 'number') s += r[k] as number; totals[k] = s; }
  return { type, rows: out, warnings, meta: { rowCount: out.length, columns: headers.filter(Boolean), mapped: Object.keys(map), dateRange: start ? { start, end } : undefined, totals,
    quality: { read, kept: out.length, skippedBlank, skippedTotals: skippedTotals + repeatedHeaders, duplicates, invalid, numberFormat: euro ? '1.234,56' : '1,234.56', dateFormat: dateSamples.some(s => /^\d{1,2}[/.-]\d{1,2}[/.-]/.test(s.trim())) ? (order.order === 'DMY' ? 'day/month/year' : 'month/day/year') + (order.ambiguous ? ' (assumed)' : '') : 'unambiguous', fingerprint: fingerprint(out, totals) } } };
}

/** Parse off the main thread when the browser allows it, so large files never freeze the page. */
export async function parseFile(file: File, forced: DocumentType | 'auto', aov = 150): Promise<ParseResult> {
  const buf = await file.arrayBuffer();
  if (typeof Worker !== 'undefined' && typeof window !== 'undefined' && buf.byteLength > 256 * 1024) {
    try {
      return await new Promise<ParseResult>((resolve, reject) => {
        const w = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = e => { w.terminate(); if (e.data.ok) resolve(e.data.result); else reject(new ParseError(e.data.error)); };
        w.onerror = () => { w.terminate(); reject(new Error('worker')); };
        w.postMessage({ buf, name: file.name, forced, aov }, [buf]);
      });
    } catch (e) { if (e instanceof ParseError) throw new Error(e.message); return parseBuffer(await file.arrayBuffer(), file.name, forced, aov); }
  }
  return parseBuffer(buf, file.name, forced, aov);
}
class ParseError extends Error {}

export function exportRows(rows: Row[], fileName: string) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return saveFile(fileName.replace(/\.(xlsx|xls|csv)$/i, '') + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

export function rowsToCsv(rows: Row[]) {
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const q = (v: unknown) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
}

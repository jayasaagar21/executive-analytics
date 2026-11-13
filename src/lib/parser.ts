import * as XLSX from 'xlsx';
import type { DocumentMeta, DocumentType, Row } from './types';

/** Header aliases per document type. The first alias that matches a column wins. */
const MAPPINGS: Record<DocumentType, Record<string, string[]>> = {
  'marketing-online': {
    campaign: ['campaign name', 'campaign', 'ad name', 'name'],
    platform: ['platform', 'channel', 'source', 'network'],
    date: ['date', 'day', 'period', 'week'],
    impressions: ['impressions', 'impr', 'reach', 'views'],
    clicks: ['clicks', 'link clicks', 'engagements', 'click'],
    spend: ['spend', 'cost', 'amount spent', 'budget'],
    conversions: ['conversions', 'conv', 'results', 'purchases', 'leads'],
    revenue: ['revenue', 'conversion value', 'sales', 'purchase value'],
    ctr: ['ctr', 'click-through rate', 'click rate'],
    cpa: ['cpa', 'cost per acquisition', 'cost per result'],
    roi: ['roi', 'roas', 'return on ad spend'],
  },
  'financial-invoices': {
    invoiceNumber: ['invoice number', 'invoice #', 'invoice id', 'invoice', 'id'],
    client: ['client', 'client name', 'customer', 'company', 'account'],
    amount: ['amount', 'total', 'invoice amount', 'value'],
    issueDate: ['issue date', 'invoice date', 'date', 'created'],
    dueDate: ['due date', 'payment due', 'due'],
    paidDate: ['paid date', 'payment date', 'paid on'],
    status: ['status', 'payment status', 'state'],
  },
  'website-analytics': {
    date: ['date', 'day', 'period'],
    page: ['page', 'page path', 'landing page', 'url'],
    source: ['source', 'traffic source', 'channel', 'medium'],
    device: ['device', 'device type', 'device category'],
    sessions: ['sessions', 'visits'],
    users: ['users', 'unique visitors', 'unique users', 'active users'],
    pageviews: ['pageviews', 'page views', 'views'],
    bounceRate: ['bounce rate', 'bounce %', 'bounce'],
    avgDuration: ['avg session duration', 'avg time', 'time on page', 'session duration', 'duration'],
    conversions: ['conversions', 'goal completions', 'signups', 'key events'],
  },
  'customer-data': {
    customerId: ['customer id', 'user id', 'client id', 'id'],
    name: ['name', 'customer name', 'full name', 'company'],
    segment: ['segment', 'tier', 'plan', 'type'],
    totalSpent: ['total spent', 'lifetime value', 'ltv', 'revenue', 'spent'],
    orderCount: ['order count', 'orders', 'purchases', 'transactions'],
    firstPurchase: ['first purchase', 'signup date', 'created', 'joined', 'start date'],
    lastPurchase: ['last purchase', 'last order', 'latest purchase', 'last active'],
    status: ['status', 'customer status', 'state'],
  },
};

const NUMERIC = new Set(['impressions', 'clicks', 'spend', 'conversions', 'revenue', 'ctr', 'cpa', 'roi', 'amount', 'sessions', 'users', 'pageviews', 'bounceRate', 'avgDuration', 'totalSpent', 'orderCount']);
const DATES = new Set(['date', 'issueDate', 'dueDate', 'paidDate', 'firstPurchase', 'lastPurchase']);

const norm = (s: string) => s.toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();

function mapColumns(headers: string[], type: DocumentType) {
  const h = headers.map(norm);
  const used = new Set<number>();
  const map: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(MAPPINGS[type])) {
    let idx = -1;
    for (const a of aliases) { idx = h.findIndex((x, i) => !used.has(i) && x === a); if (idx >= 0) break; }
    if (idx < 0) for (const a of aliases) { idx = h.findIndex((x, i) => !used.has(i) && (x.startsWith(a + ' ') || x.endsWith(' ' + a) || x.includes(a))); if (idx >= 0) break; }
    if (idx >= 0) { map[key] = idx; used.add(idx); }
  }
  return map;
}

/** Pick the document type whose columns match best. */
export function detectType(headers: string[]): DocumentType {
  let best: DocumentType = 'marketing-online', score = -1;
  for (const t of Object.keys(MAPPINGS) as DocumentType[]) {
    const s = Object.keys(mapColumns(headers, t)).length / Object.keys(MAPPINGS[t]).length;
    if (s > score) { score = s; best = t; }
  }
  return best;
}

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v).trim();
  const neg = /^\(.*\)$/.test(s);
  const n = parseFloat(s.replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? null : neg ? -n : n;
}

function toDate(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'number') { // Excel serial date
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null;
  }
  const s = String(v).trim();
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // 31/12/2025 or 12/31/2025
  if (dmy) {
    let [, a, b, y] = dmy; let m = +a, d = +b;
    if (m > 12) [m, d] = [d, m];
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

const today = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

function derive(r: Row, type: DocumentType, aov: number) {
  const n = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : null);
  if (type === 'marketing-online') {
    const imp = n('impressions'), clk = n('clicks'), sp = n('spend'), cv = n('conversions');
    if (n('ctr') === null && imp && clk !== null) r.ctr = +((clk / imp) * 100).toFixed(2);
    if (n('cpa') === null && sp !== null && cv) r.cpa = +(sp / cv).toFixed(2);
    if (n('revenue') === null && cv !== null) { r.revenue = Math.round(cv * aov); r.revenueEstimated = 1; }
    const rev = n('revenue');
    if (n('roi') === null && rev !== null && sp) r.roi = +(((rev - sp) / sp) * 100).toFixed(1);
    if (!r.platform) r.platform = 'Other';
  }
  if (type === 'financial-invoices') {
    const st = String(r.status ?? '').toLowerCase();
    if (st.includes('paid') && !st.includes('unpaid')) r.status = 'paid';
    else if (st.includes('overdue') || st.includes('late')) r.status = 'overdue';
    else if (r.paidDate) r.status = 'paid';
    else r.status = r.dueDate && String(r.dueDate) < today() ? 'overdue' : 'pending';
    r.daysOutstanding = r.status !== 'paid' && r.dueDate ? Math.max(0, daysBetween(String(r.dueDate), today())) : 0;
  }
  if (type === 'website-analytics') {
    if (n('bounceRate') !== null && (n('bounceRate') as number) <= 1) r.bounceRate = +((n('bounceRate') as number) * 100).toFixed(1);
  }
  return r;
}

export interface ParseResult { type: DocumentType; rows: Row[]; meta: DocumentMeta; warnings: string[] }

export async function parseFile(file: File, forced: DocumentType | 'auto', aov = 150): Promise<ParseResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('The file has no sheets.');
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, raw: true });
  const headerRow = grid.findIndex(r => (r as unknown[]).filter(c => c !== null && String(c).trim() !== '').length >= 2);
  if (headerRow < 0) throw new Error('The file is empty or has fewer than two columns.');
  const headers = (grid[headerRow] as unknown[]).map(h => String(h ?? '').trim());
  const type = forced === 'auto' ? detectType(headers) : forced;
  const map = mapColumns(headers, type);
  const required: Record<DocumentType, string[]> = {
    'marketing-online': ['spend'], 'financial-invoices': ['amount'], 'website-analytics': ['sessions'], 'customer-data': ['totalSpent'],
  };
  const missing = required[type].filter(k => map[k] === undefined);
  if (missing.length) throw new Error(`This doesn't look like a ${type.replace('-', ' ')} file: no column for ${missing.join(', ')}. Found: ${headers.filter(Boolean).slice(0, 8).join(', ')}.`);
  const rows: Row[] = [];
  for (const raw of grid.slice(headerRow + 1) as unknown[][]) {
    if (!raw || raw.every(c => c === null || String(c).trim() === '')) continue;
    const r: Row = {};
    for (const [k, i] of Object.entries(map)) {
      const v = raw[i];
      r[k] = NUMERIC.has(k) ? toNumber(v) : DATES.has(k) ? toDate(v) : v === null || v === undefined ? null : String(v).trim();
    }
    if (/^(total|grand total|sum)$/i.test(String(r.campaign ?? r.client ?? r.name ?? r.page ?? ''))) continue; // skip footer totals
    rows.push(derive(r, type, aov));
  }
  if (!rows.length) throw new Error('No data rows found under the header row.');
  const warnings: string[] = [];
  const unmapped = headers.filter((h, i) => h && !Object.values(map).includes(i));
  if (unmapped.length) warnings.push(`Ignored columns: ${unmapped.slice(0, 6).join(', ')}${unmapped.length > 6 ? '…' : ''}`);
  if (type === 'marketing-online' && map.revenue === undefined) warnings.push(`No revenue column: revenue estimated at ${aov} per conversion (change in Settings).`);
  const dateKey = ['date', 'issueDate', 'lastPurchase'].find(k => map[k] !== undefined);
  const dates = dateKey ? rows.map(r => r[dateKey]).filter(Boolean).map(String).sort() : [];
  const sum = (k: string) => rows.reduce((s, r) => s + (typeof r[k] === 'number' ? (r[k] as number) : 0), 0);
  const totals: Record<string, number> = {};
  for (const k of ['spend', 'conversions', 'revenue', 'amount', 'sessions', 'totalSpent']) if (map[k] !== undefined || (k === 'revenue' && type === 'marketing-online')) totals[k] = sum(k);
  return { type, rows, warnings, meta: { rowCount: rows.length, columns: headers.filter(Boolean), mapped: Object.keys(map), dateRange: dates.length ? { start: dates[0], end: dates[dates.length - 1] } : undefined, totals } };
}

export function exportRows(rows: Row[], fileName: string) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  XLSX.writeFile(wb, fileName.replace(/\.(xlsx|xls|csv)$/i, '') + '.xlsx');
}

export function rowsToCsv(rows: Row[]) {
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const q = (v: unknown) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
}

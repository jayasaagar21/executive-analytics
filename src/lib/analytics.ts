import type { DocumentRecord, Row, Settings } from './types';
import { buildDataModel, type DataModel } from './relations';
import { buildCampaignReport, type CampaignReport } from './campaign';
import { dailyDocs } from './time';

/* ─────────────── helpers ─────────────── */
export function money(n: number, cur: Settings['currency']) {
  return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: cur, maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 }).format(n);
}
const D = 864e5;
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
export const pct = (a: number, b: number) => (b ? (a - b) / b : a ? 1 : 0);
const monthKey = (iso: string) => iso.slice(0, 7);
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * D).toISOString().slice(0, 10);
const monthLabel = (key: string) => new Date(key + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function group<T>(xs: T[], key: (x: T) => string) { const m = new Map<string, T[]>(); for (const x of xs) { const k = key(x); const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); } return m; }
function lastMonths(endIso: string, n: number) { const out: string[] = []; const d = new Date(endIso + 'T00:00:00Z'); d.setUTCDate(1); for (let i = n - 1; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); out.push(x.toISOString().slice(0, 7)); } return out; }

/* ─────────────── model ─────────────── */
export interface CampaignAgg { name: string; platform: string; spend: number; revenue: number; conversions: number; clicks: number; impressions: number; ctr: number; cvr: number; cpa: number; roi: number; estimated: boolean }
export interface Insight { calc?: string; confidence?: 'High' | 'Medium'; impact?: number; id: string; kind: 'anomaly' | 'performance' | 'opportunity' | 'risk' | 'milestone'; severity: 'critical' | 'warning' | 'info' | 'success'; title: string; body: string; metric?: string; value?: string; change?: number; action: string; spark?: number[]; source: string; view: string }

export interface Model {
  has: { marketing: boolean; web: boolean; finance: boolean; customers: boolean; any: boolean };
  sampleOnly: boolean;
  asOf: string; from: string; prevFrom: string; rangeDays: number; today: string;
  /** Is there a full previous period to compare against, per source? When not, no change figures are shown. */
  compare: { marketing: boolean; web: boolean; revenue: boolean };
  sources: string[];
  marketing: ReturnType<typeof marketingModel> | null;
  web: ReturnType<typeof webModel> | null;
  finance: ReturnType<typeof financeModel> | null;
  customers: ReturnType<typeof customerModel> | null;
  revenueMonthly: { key: string; month: string; revenue: number; target: number; forecast?: number; lo?: number; hi?: number; partial?: boolean }[];
  revenueSource: 'invoices' | 'marketing' | 'none';
  revenueKpi: { cur: number; prev: number };
  forecast: { next: number; growth: number; slope: number; months: number; band: number } | null;
  funnel: { stage: string; value: number; rate: number }[];
  insights: Insight[];
  headline: string;
  data: DataModel;
  campaign: CampaignReport | null;
}

function dateOf(r: Row, k: string) { const v = str(r[k]); return v.length >= 10 ? v.slice(0, 10) : ''; }

function marketingModel(rows: Row[], from: string, prevFrom: string, to: string, s: Settings, prevOk: boolean) {
  const cur = rows.filter(r => { const d = dateOf(r, 'date'); return !d || (d > from && d <= to); });
  const prev = prevOk ? rows.filter(r => { const d = dateOf(r, 'date'); return d && d > prevFrom && d <= from; }) : [];
  const tot = (xs: Row[]) => ({ spend: sum(xs, r => num(r.spend)), revenue: sum(xs, r => num(r.revenue)), conversions: sum(xs, r => num(r.conversions)), clicks: sum(xs, r => num(r.clicks)), impressions: sum(xs, r => num(r.impressions)) });
  const t = tot(cur), p = tot(prev);
  const agg = (name: string, platform: string, xs: Row[]): CampaignAgg => {
    const a = tot(xs);
    return { name, platform, ...a, ctr: a.impressions ? (a.clicks / a.impressions) * 100 : 0, cvr: a.clicks ? (a.conversions / a.clicks) * 100 : 0, cpa: a.conversions ? a.spend / a.conversions : 0, roi: a.spend ? ((a.revenue - a.spend) / a.spend) * 100 : 0, estimated: xs.some(r => r.revenueEstimated) };
  };
  const campaigns = [...group(cur, r => str(r.campaign) || 'Unnamed').entries()].map(([k, xs]) => agg(k, str(xs[0].platform) || 'Other', xs)).sort((a, b) => b.roi - a.roi);
  const platforms = [...group(cur, r => str(r.platform) || 'Other').entries()].map(([k, xs]) => agg(k, k, xs)).sort((a, b) => b.spend - a.spend);
  const prevPlatforms = new Map([...group(prev, r => str(r.platform) || 'Other').entries()].map(([k, xs]) => [k, agg(k, k, xs)]));
  const daily = [...group(cur.filter(r => dateOf(r, 'date')), r => dateOf(r, 'date')).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, xs]) => { const a = tot(xs); return { date: d, ...a, cpa: a.conversions ? a.spend / a.conversions : 0 }; });
  const wd = WEEKDAYS.map((name, i) => { const xs = daily.filter(x => new Date(x.date + 'T00:00:00Z').getUTCDay() === i); const sp = sum(xs, x => x.spend), cv = sum(xs, x => x.conversions); return { day: name, spend: xs.length ? sp / xs.length : 0, cpa: cv ? sp / cv : 0, conversions: xs.length ? cv / xs.length : 0 }; });
  const weekendCpa = (() => { const xs = daily.filter(x => [0, 6].includes(new Date(x.date + 'T00:00:00Z').getUTCDay())); const cv = sum(xs, x => x.conversions); return cv ? sum(xs, x => x.spend) / cv : 0; })();
  const weekdayCpa = (() => { const xs = daily.filter(x => ![0, 6].includes(new Date(x.date + 'T00:00:00Z').getUTCDay())); const cv = sum(xs, x => x.conversions); return cv ? sum(xs, x => x.spend) / cv : 0; })();
  // efficiency matrix: platform × metric, scored 0..1 against the best platform
  const metrics = [['CTR', 'ctr', 1], ['Conv. rate', 'cvr', 1], ['CPA', 'cpa', -1], ['ROI', 'roi', 1]] as const;
  const matrix = platforms.map(pl => ({ platform: pl.name, cells: metrics.map(([label, k, dir]) => {
    const vals = platforms.map(x => x[k]).filter(v => v > 0); const mx = Math.max(...vals), mn = Math.min(...vals);
    const v = pl[k]; const score = mx === mn ? 1 : dir > 0 ? (v - mn) / (mx - mn) : (mx - v) / (mx - mn);
    return { label, value: v, score: v > 0 ? score : 0 };
  }) }));
  const benchmark = s.roiBenchmark;
  return { t, p, campaigns, platforms, prevPlatforms, daily, weekday: wd, weekendCpa, weekdayCpa, matrix, benchmark, roi: t.spend ? ((t.revenue - t.spend) / t.spend) * 100 : 0, prevRoi: p.spend ? ((p.revenue - p.spend) / p.spend) * 100 : 0, estimated: cur.some(r => r.revenueEstimated) };
}

function webModel(rows: Row[], from: string, prevFrom: string, to: string, s: Settings, prevOk: boolean) {
  const cur = rows.filter(r => { const d = dateOf(r, 'date'); return !d || (d > from && d <= to); });
  const prev = prevOk ? rows.filter(r => { const d = dateOf(r, 'date'); return d && d > prevFrom && d <= from; }) : [];
  const tot = (xs: Row[]) => { const ses = sum(xs, r => num(r.sessions)); const bw = sum(xs, r => num(r.sessions) * num(r.bounceRate)); const dw = sum(xs, r => num(r.sessions) * num(r.avgDuration)); return { sessions: ses, users: sum(xs, r => num(r.users)), pageviews: sum(xs, r => num(r.pageviews)), conversions: sum(xs, r => num(r.conversions)), bounce: ses ? bw / ses : 0, duration: ses ? dw / ses : 0 }; };
  const t = tot(cur), p = tot(prev);
  const by = (k: string) => { const pg = group(prev, r => str(r[k]) || '(not set)'); return [...group(cur, r => str(r[k]) || '(not set)').entries()].map(([name, xs]) => ({ name, ...tot(xs), prev: tot(pg.get(name) ?? []) })).sort((a, b) => b.sessions - a.sessions); };
  const daily = [...group(cur.filter(r => dateOf(r, 'date')), r => dateOf(r, 'date')).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, xs]) => ({ date: d, ...tot(xs) }));
  // anomaly: last 5 days per source vs the 28 days before, same weekday mix
  const all = rows.filter(r => dateOf(r, 'date'));
  const anomalies: { source: string; change: number; recent: number; baseline: number; spark: number[]; z: number }[] = [];
  if (all.length) {
    let last = ''; for (const r of all) { const d = dateOf(r, 'date'); if (d > last) last = d; }
    const recentFrom = addDays(last, -5), baseFrom = addDays(last, -33);
    for (const [src, xs] of group(all, r => str(r.source) || 'All traffic')) {
      const byDay = new Map<string, number>(); for (const r of xs) { const d = dateOf(r, 'date'); if (d > baseFrom) byDay.set(d, (byDay.get(d) ?? 0) + num(r.sessions)); }
      const perDay = (a: string, b: string) => [...byDay.entries()].filter(([d]) => d > a && d <= b).sort(([x], [y]) => x.localeCompare(y)).map(([, v]) => v);
      const rec = perDay(recentFrom, last), base = perDay(baseFrom, recentFrom);
      if (rec.length < 3 || base.length < 14) continue;
      const rm = sum(rec, x => x) / rec.length, bm = sum(base, x => x) / base.length;
      const ch = pct(rm, bm);
      // how unusual is it? the recent average against day-to-day variation in the baseline (standard error of a 5-day mean)
      const sd = Math.sqrt(sum(base, x => (x - bm) ** 2) / Math.max(1, base.length - 1)); const z = sd ? (rm - bm) / (sd / Math.sqrt(rec.length)) : (rm === bm ? 0 : 99 * Math.sign(rm - bm));
      if (Math.abs(ch) * 100 >= s.anomalyThreshold && Math.abs(z) >= 3 && bm >= 20) anomalies.push({ source: src, change: ch, recent: rm, baseline: bm, spark: perDay(addDays(last, -14), last), z });
    }
  }
  return { t, p, sources: by('source'), pages: by('page'), devices: by('device'), daily, anomalies: anomalies.sort((a, b) => a.change - b.change) };
}

function financeModel(rows: Row[], from: string, to: string) {
  const inWin = rows.filter(r => { const d = dateOf(r, 'issueDate'); return !d || (d > from && d <= to); });
  const open = rows.filter(r => r.status !== 'paid');
  const invoiced = sum(inWin, r => num(r.amount)), collected = sum(inWin.filter(r => r.status === 'paid'), r => num(r.amount));
  const outstanding = sum(open, r => num(r.amount)), overdue = sum(open.filter(r => r.status === 'overdue'), r => num(r.amount));
  const buckets = [['Not yet due', 0, 0], ['1–30 days', 1, 30], ['31–60 days', 31, 60], ['61–90 days', 61, 90], ['90+ days', 91, 1e9]] as const;
  const aging = buckets.map(([label, a, b]) => { const xs = open.filter(r => { const d = num(r.daysOutstanding); return r.status === 'pending' ? a === 0 : d >= a && d <= b && a > 0; }); return { label, amount: sum(xs, r => num(r.amount)), count: xs.length }; });
  // days to pay, by month paid
  const paid = rows.filter(r => r.status === 'paid' && dateOf(r, 'paidDate') && dateOf(r, 'issueDate'));
  const dtp = [...group(paid, r => monthKey(dateOf(r, 'paidDate'))).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, xs]) => ({ key: k, month: monthLabel(k), days: sum(xs, r => (Date.parse(dateOf(r, 'paidDate')) - Date.parse(dateOf(r, 'issueDate'))) / D) / xs.length }));
  const clients = [...group(rows, r => str(r.client) || 'Unknown').entries()].map(([name, xs]) => ({ name, invoiced: sum(xs, r => num(r.amount)), open: sum(xs.filter(r => r.status !== 'paid'), r => num(r.amount)), overdue: sum(xs.filter(r => r.status === 'overdue'), r => num(r.amount)), count: xs.length })).sort((a, b) => b.invoiced - a.invoiced);
  const overdueList = open.filter(r => r.status === 'overdue').sort((a, b) => num(b.daysOutstanding) - num(a.daysOutstanding));
  return { invoiced, collected, outstanding, overdue, aging, dtp, clients, overdueList, count: inWin.length, recent: [...rows].sort((a, b) => dateOf(b, 'issueDate').localeCompare(dateOf(a, 'issueDate'))).slice(0, 12) };
}

function customerModel(rows: Row[], to: string) {
  const churned = (r: Row) => /churn|cancel|inactive|lost/i.test(str(r.status)) || (!!dateOf(r, 'lastPurchase') && Date.parse(to) - Date.parse(dateOf(r, 'lastPurchase')) > 120 * D && !/active/i.test(str(r.status)));
  const segs = [...group(rows, r => str(r.segment) || 'All customers').entries()].map(([name, xs]) => {
    const ch = xs.filter(churned).length; const ltv = sum(xs, r => num(r.totalSpent)) / xs.length;
    // cohort retention: share of customers still active k months after first purchase
    const withDates = xs.filter(r => dateOf(r, 'firstPurchase'));
    const curve = [0, 1, 2, 3, 4, 5, 6].map(k => { const elig = withDates.filter(r => Date.parse(to) - Date.parse(dateOf(r, 'firstPurchase')) >= k * 30 * D); if (elig.length < 5) return null; const kept = elig.filter(r => !churned(r) || (dateOf(r, 'lastPurchase') && Date.parse(dateOf(r, 'lastPurchase')) - Date.parse(dateOf(r, 'firstPurchase')) >= k * 30 * D)); return +(kept.length / elig.length * 100).toFixed(1); });
    let floor = 100; const mono = curve.map(v => (v === null ? null : (floor = Math.min(floor, v))));
    return { name, count: xs.length, churned: ch, churnRate: ch / xs.length, ltv, revenue: sum(xs, r => num(r.totalSpent)), curve: mono };
  }).sort((a, b) => b.revenue - a.revenue);
  const months = lastMonths(to, 12);
  const flow = months.map(k => ({ key: k, month: monthLabel(k), acquired: rows.filter(r => monthKey(dateOf(r, 'firstPurchase')) === k).length, churned: rows.filter(r => churned(r) && monthKey(dateOf(r, 'lastPurchase')) === k).length })).map(x => ({ ...x, net: x.acquired - x.churned }));
  const active = rows.filter(r => !churned(r)).length;
  return { total: rows.length, active, churned: rows.length - active, churnRate: rows.length ? (rows.length - active) / rows.length : 0, ltv: rows.length ? sum(rows, r => num(r.totalSpent)) / rows.length : 0, segments: segs, flow };
}

/* ─────────────── forecast: least squares on monthly revenue ─────────────── */
function linreg(ys: number[]) {
  const n = ys.length, xs = ys.map((_, i) => i); const mx = sum(xs, x => x) / n, my = sum(ys, y => y) / n;
  const slope = sum(xs, x => (x - mx) * (ys[x] - my)) / Math.max(1e-9, sum(xs, x => (x - mx) ** 2));
  const icpt = my - slope * mx; const resid = Math.sqrt(sum(xs, x => (ys[x] - (icpt + slope * x)) ** 2) / Math.max(1, n - 2));
  return { slope, icpt, resid };
}

/* ─────────────── build ─────────────── */
const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Invoice status and days late are worked out against today, every time, so they never go stale after upload. */
export function ageInvoice(r: Row, today: string): Row {
  const paid = r.status === 'paid', due = dateOf(r, 'dueDate'); const late = !paid && !!due && due < today;
  return { ...r, status: paid ? 'paid' : late || (r.status === 'overdue' && !due) ? 'overdue' : 'pending', daysOutstanding: late ? Math.round((Date.parse(today) - Date.parse(due)) / D) : 0 };
}
const minDate = (rows: Row[], k: string) => { let m = ''; for (const r of rows) { const d = dateOf(r, k); if (d && (!m || d < m)) m = d; } return m; };
const maxDate = (rows: Row[], k: string) => { let m = ''; for (const r of rows) { const d = dateOf(r, k); if (d > m) m = d; } return m; };

export function buildModel(docs: DocumentRecord[], s: Settings, now: Date = new Date()): Model {
  const today = isoLocal(now);
  const use = dailyDocs(docs.filter(d => d.status === 'processed' && d.includeInDashboard)).map(d => (d.documentType === 'financial-invoices' ? { ...d, rows: d.rows.map(r => ageInvoice(r, today)) } : d));
  const rowsOf = (t: DocumentRecord['documentType']) => use.filter(d => d.documentType === t).flatMap(d => d.rows);
  const mk = rowsOf('marketing-online'), web = rowsOf('website-analytics'), fin = rowsOf('financial-invoices'), cus = rowsOf('customer-data');
  const asOf = [maxDate(mk, 'date'), maxDate(web, 'date'), maxDate(fin, 'issueDate'), maxDate(cus, 'lastPurchase')].sort().pop() || today;
  const from = addDays(asOf, -s.range), prevFrom = addDays(asOf, -2 * s.range);
  const has = { marketing: mk.length > 0, web: web.length > 0, finance: fin.length > 0, customers: cus.length > 0, any: use.length > 0 };
  // a change figure needs a whole previous period: the source's history must reach back to its start
  const covers = (first: string) => !!first && first <= addDays(prevFrom, 2);
  const compare = { marketing: covers(minDate(mk, 'date')), web: covers(minDate(web, 'date')), revenue: covers(has.finance ? minDate(fin, 'issueDate') : minDate(mk, 'date')) };
  const partial = addDays(asOf, 1).slice(8, 10) !== '01'; // the latest month is incomplete unless the data ends on its last day
  const marketing = has.marketing ? marketingModel(mk, from, prevFrom, asOf, s, compare.marketing) : null;
  const webm = has.web ? webModel(web, from, prevFrom, asOf, s, compare.web) : null;
  const finance = has.finance ? financeModel(fin, from, asOf) : null;
  const customers = has.customers ? customerModel(cus, asOf) : null;

  // revenue by month: invoices if we have them, otherwise attributed campaign revenue
  const revenueSource: Model['revenueSource'] = has.finance ? 'invoices' : has.marketing ? 'marketing' : 'none';
  const months = lastMonths(asOf, 12);
  const revByMonth = new Map<string, number>();
  if (revenueSource === 'invoices') for (const r of fin) { const k = monthKey(dateOf(r, 'issueDate')); revByMonth.set(k, (revByMonth.get(k) ?? 0) + num(r.amount)); }
  if (revenueSource === 'marketing') for (const r of mk) { const k = monthKey(dateOf(r, 'date')); revByMonth.set(k, (revByMonth.get(k) ?? 0) + num(r.revenue)); }
  const revenueMonthly: Model['revenueMonthly'] = months.map(k => ({ key: k, month: monthLabel(k), revenue: Math.round(revByMonth.get(k) ?? 0), target: s.monthlyTarget }));
  if (partial) revenueMonthly[revenueMonthly.length - 1].partial = true;
  const inRange = (d: string, a: string, b: string) => d > a && d <= b;
  const revenueKpi = revenueSource === 'invoices'
    ? { cur: sum(fin.filter(r => inRange(dateOf(r, 'issueDate'), from, asOf)), r => num(r.amount)), prev: compare.revenue ? sum(fin.filter(r => inRange(dateOf(r, 'issueDate'), prevFrom, from)), r => num(r.amount)) : 0 }
    : marketing ? { cur: marketing.t.revenue, prev: marketing.p.revenue } : { cur: 0, prev: 0 };
  let forecast: Model['forecast'] = null;
  const series = revenueMonthly.filter(m => m.revenue > 0);
  // the latest month is usually partial; leave it out of the fit
  const fitOn = series.length >= 4 ? series.slice(0, partial ? -1 : undefined) : [];
  if (fitOn.length >= 3) {
    const { slope, icpt, resid } = linreg(fitOn.map(m => m.revenue));
    const n0 = fitOn.length;
    const last = revenueMonthly[revenueMonthly.length - 1];
    const base = new Date(last.key + '-01T00:00:00Z');
    if (partial) { last.forecast = Math.round(icpt + slope * (n0)); last.lo = Math.round(last.forecast - 1.64 * resid); last.hi = Math.round(last.forecast + 1.64 * resid); }
    const lastActual = fitOn[fitOn.length - 1];
    const idx = revenueMonthly.indexOf(lastActual as typeof revenueMonthly[number]);
    if (idx >= 0) { revenueMonthly[idx].forecast = revenueMonthly[idx].revenue; revenueMonthly[idx].lo = revenueMonthly[idx].revenue; revenueMonthly[idx].hi = revenueMonthly[idx].revenue; }
    for (let i = 1; i <= 4; i++) {
      const k = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + i, 1)).toISOString().slice(0, 7);
      const step = n0 + (partial ? i : i - 1);
      const f = Math.max(0, Math.round(icpt + slope * step)); const band = 1.64 * resid * Math.sqrt(1 + i / 4);
      revenueMonthly.push({ key: k, month: monthLabel(k), revenue: NaN, target: s.monthlyTarget, forecast: f, lo: Math.max(0, Math.round(f - band)), hi: Math.round(f + band) });
    }
    const lastFit = icpt + slope * (n0 - 1);
    forecast = { next: Math.max(0, Math.round(icpt + slope * (partial ? n0 + 1 : n0))), growth: lastFit ? slope / lastFit : 0, slope, months: n0, band: Math.round(1.64 * resid) };
  }

  // journey: impressions → clicks → conversions (or sessions → engaged → conversions without ad data)
  const funnel: Model['funnel'] = [];
  const pushF = (stage: string, value: number) => { const prev = funnel[funnel.length - 1]; funnel.push({ stage, value, rate: prev && prev.value ? value / prev.value : 1 }); };
  if (marketing) { pushF('Impressions', marketing.t.impressions); pushF('Clicks', marketing.t.clicks); pushF('Conversions', marketing.t.conversions); }
  else if (webm) { pushF('Sessions', webm.t.sessions); pushF('Engaged sessions', Math.round(webm.t.sessions * (1 - webm.t.bounce / 100))); pushF('Conversions', webm.t.conversions); }

  const data = buildDataModel(use, from, asOf, asOf);
  const campaign = buildCampaignReport(use, from, prevFrom, asOf, s, data, compare.web);
  const order = { critical: 0, warning: 1, info: 2, success: 3 };
  const insights = [...buildInsights({ marketing, web: webm, finance, customers, forecast, revenueMonthly, s }), ...combinedInsights(data, webm, s), ...campaignInsights(campaign)].sort((a, b) => order[a.severity] - order[b.severity] || Number(b.kind === 'anomaly') - Number(a.kind === 'anomaly') || (b.impact ?? 0) - (a.impact ?? 0)); // sudden changes first (they are time-sensitive), then the most money at stake
  // when another source explains a drop, say so on the drop itself: one finding, its cause, one action
  const why = insights.find(i => i.id === 'c-why-organic'), drop = insights.find(i => i.id.startsWith('web-anom-') && /organic/i.test(i.id) && (i.change ?? 0) < 0);
  if (why && drop) { drop.body += ` Cause: ${why.title.replace('Organic drop explained: ', '')}; ${why.body.split('; ').slice(1).join('; ') || why.body}`; drop.action = why.action; drop.source = 'GA4 × Search Console'; drop.confidence = 'High'; insights.splice(insights.indexOf(why), 1); }
  const sampleOnly = use.length > 0 && use.every(d => d.sample);
  const model: Model = { has, sampleOnly, asOf, from, prevFrom, rangeDays: s.range, today, compare, sources: use.map(d => d.fileName), marketing, web: webm, finance, customers, revenueMonthly, revenueSource, revenueKpi, forecast, funnel, insights, headline: '', data, campaign };
  model.headline = headline(model);
  return model;
}

function headline(m: Model) {
  if (!m.has.any) return 'Upload your first report to see the story here.';
  const parts: string[] = [];
  const thisMonth = m.revenueMonthly.filter(x => !isNaN(x.revenue)).slice(-1)[0];
  if (m.marketing) {
    const ch = pct(m.marketing.t.revenue, m.marketing.p.revenue);
    parts.push(m.marketing.p.revenue ? `Campaign revenue is ${ch >= 0 ? 'up' : 'down'} ${Math.abs(ch * 100).toFixed(0)}% on the previous ${m.rangeDays} days, at a ${m.marketing.roi.toFixed(0)}% return on spend` : `Campaigns returned ${m.marketing.roi.toFixed(0)}% on spend over the last ${m.rangeDays} days`);
  } else if (thisMonth) parts.push(`Revenue this month is ${Math.round(thisMonth.revenue / 1000)}K`);
  const crit = m.insights.filter(i => i.severity === 'critical' || i.severity === 'warning');
  if (crit.length) parts.push(`${crit.length} thing${crit.length > 1 ? 's need' : ' needs'} attention, starting with ${crit[0].title.charAt(0).toLowerCase() + crit[0].title.slice(1)}`);
  return parts.join('. ') + '.';
}

/* ─────────────── insights that need two sources joined ─────────────── */
function combinedInsights(dm: DataModel, web: Model['web'], s: Settings): Insight[] {
  const out: Insight[] = []; const $ = (n: number) => money(n, s.currency); const f0 = (n: number) => Math.round(n).toLocaleString('en-US');
  for (const c of (dm.customers360 ?? []).filter(x => x.flag !== 'ok').slice(0, 2)) out.push(c.flag === 'churned-owes'
    ? { id: 'x-churned-owes-' + c.client, kind: 'risk', severity: 'critical', source: 'Invoices × CRM', view: 'datamodel', metric: 'Overdue', value: $(c.overdue),
        title: `${c.crmName} is marked ${c.status.toLowerCase()} in the CRM but still owes ${$(c.overdue)}`,
        body: `Invoices to “${c.client}” match CRM account “${c.crmName}” (${c.segment}). The oldest unpaid invoice is ${c.oldestLate} days late; the last order was ${c.lastOrder}.`,
        action: 'Send it to collections before the account is closed out.', impact: c.overdue, confidence: 'High', calc: `Unpaid invoices past due for “${c.client}”, matched to the CRM by company name` }
    : { id: 'x-at-risk-' + c.client, kind: 'risk', severity: 'warning', source: 'Invoices × CRM', view: 'datamodel', metric: 'Overdue', value: $(c.overdue),
        title: `${c.client} owes ${$(c.overdue)} and hasn't ordered in ${c.daysSinceOrder} days`,
        body: `${c.segment} account, still “${c.status}” in the CRM. Unpaid invoices up to ${c.oldestLate} days late and no new order since ${c.lastOrder}: a churn risk hiding behind an open balance.`,
        action: 'Have the account owner call this week: collect, and find out why orders stopped.', impact: c.overdue, confidence: 'High', calc: `Unpaid invoices past due, and days since the CRM last-order date (${c.lastOrder})` });
  const sus = dm.campaigns?.filter(c => c.clicks > 0 && c.tagged < 0.5).sort((a, b) => a.tagged - b.tagged)[0];
  if (sus) out.push({ id: 'x-untagged-' + sus.campaign, kind: 'anomaly', severity: 'warning', source: 'Paid media × Website', view: 'datamodel', metric: 'Clicks that arrive tagged', value: (sus.tagged * 100).toFixed(0) + '%',
    title: `Only ${(sus.tagged * 100).toFixed(0)}% of ${sus.campaign} clicks reach the site tagged`,
    body: `${f0(sus.clicks)} ad clicks, but just ${f0(sus.sessions)} sessions carry the campaign tag${dm.untagged ? `; ${f0(dm.untagged.sessions)} ${dm.untagged.source} sessions arrive as “(not set)”` : ''}. ${(() => { const rest = (dm.campaigns ?? []).filter(c => c !== sus && c.clicks > 0).map(c => c.tagged); return rest.length ? `Every other campaign lands above ${Math.floor(Math.min(...rest) * 100)}%, so ` : 'So '; })()}its site results are under-counted.`,
    calc: `Tagged sessions ÷ ad clicks = ${f0(sus.sessions)} ÷ ${f0(sus.clicks)} = ${(sus.tagged * 100).toFixed(0)}%`, confidence: 'High',
    action: `Fix the UTM campaign tag on the ${sus.platform} ads, then re-check this rate.` });
  const drop = web?.anomalies.find(a => a.change < 0);
  if (dm.spendTrafficR !== null && dm.spendTrafficR > 0.6 && drop) out.push({ id: 'x-spend-traffic', kind: 'performance', severity: 'info', source: 'Paid media × Website', view: 'datamodel', metric: 'Spend ↔ paid sessions', value: 'r = ' + dm.spendTrafficR.toFixed(2),
    title: `Paid traffic follows ad spend; the ${drop.source} drop doesn't`,
    body: `Day by day, paid sessions move with spend (correlation ${dm.spendTrafficR.toFixed(2)}), and spend held steady in the last 5 days. The ${drop.source} fall is not a budget effect.`,
    action: `Look at search rankings, recent site changes and tracking for ${drop.source}.` });
  return out;
}

function campaignInsights(c: CampaignReport | null): Insight[] {
  if (!c) return [];
  const out: Insight[] = [];
  const why = c.wrong.find(f => f.kind === 'Explained');
  if (why) out.push({ id: 'c-why-organic', kind: 'anomaly', severity: 'warning', source: 'GA4 × Search Console', view: 'campaign', metric: 'Avg position', value: why.metric?.replace('pos ', '') ?? '', title: why.title.replace(/^Why: /, 'Organic drop explained: '), body: why.detail, action: c.actions.find(a => a.startsWith('Check what changed')) ?? 'Check recent site changes on the affected pages.' });
  const claim = c.wrong.find(f => f.kind === 'Tracking gap' && f.title.startsWith('Ad platforms'));
  if (claim) out.push({ id: 'c-overclaim', kind: 'risk', severity: 'info', source: 'Paid media × GA4', view: 'campaign', metric: 'Over-claim', value: claim.metric ?? '', title: claim.title, body: claim.detail, action: 'Compare channels on GA4 key events, not platform-reported conversions.' });
  const org = c.well.find(f => f.kind === 'Correlation');
  if (org) out.push({ id: 'c-organic-convert', kind: 'opportunity', severity: 'info', source: 'Organic social × GA4', view: 'campaign', metric: 'Conversion', value: org.metric ?? '', title: org.title, body: org.detail, action: c.actions.find(a => a.startsWith('Boost')) ?? 'Promote the best organic posts.' });
  const fade = c.wrong.find(f => f.kind === 'Detractor' && f.sources.includes('Organic social'));
  if (fade) out.push({ id: 'c-social-fade', kind: 'performance', severity: 'warning', source: 'Organic social', view: 'campaign', metric: 'Reach per post', value: fade.metric ?? '', title: fade.title, body: fade.detail, action: c.actions.find(a => a.startsWith('Cut')) ?? 'Shift effort to the platforms that still reach people.' });
  return out;
}

/* ─────────────── insights ─────────────── */
function buildInsights(x: { marketing: Model['marketing']; web: Model['web']; finance: Model['finance']; customers: Model['customers']; forecast: Model['forecast']; revenueMonthly: Model['revenueMonthly']; s: Settings }): Insight[] {
  const out: Insight[] = [];
  const f0 = (n: number) => Math.round(n).toLocaleString('en-US');
  const { marketing: mk, web, finance: fin, customers: cus, s } = x;
  const $ = (n: number) => money(n, s.currency);
  if (web) for (const a of web.anomalies.slice(0, 2)) out.push({ id: 'web-anom-' + a.source, kind: 'anomaly', severity: a.change < 0 ? 'critical' : 'success', source: 'Website analytics', view: 'reports',
    title: `${a.source} traffic ${a.change < 0 ? 'dropped' : 'jumped'} ${Math.abs(a.change * 100).toFixed(0)}%`,
    body: `Over the last 5 days ${a.source} averaged ${f0(a.recent)} sessions a day against ${f0(a.baseline)} in the 4 weeks before.`,
    metric: 'Sessions / day', value: f0(a.recent), change: a.change * 100, spark: a.spark, confidence: Math.abs(a.z) >= 5 ? 'High' : 'Medium',
    calc: `(last 5 days − prior 28 days) ÷ prior = (${f0(a.recent)} − ${f0(a.baseline)}) ÷ ${f0(a.baseline)} = ${(a.change * 100).toFixed(0)}%; ${Math.abs(a.z) >= 99 ? 'far' : Math.abs(a.z).toFixed(1) + ' standard errors'} outside normal day-to-day variation`,
    action: a.change < 0 ? (/referral/i.test(a.source) ? `Ask ${a.source.split(' /')[0]} whether the link to your site was moved or removed, and check its landing page for a broken redirect.` : `Check tracking, recent site releases and ranking changes for ${a.source}.`) : `Find what drove the ${a.source} spike and repeat it.` });
  if (mk && mk.platforms.length) {
    const best = [...mk.platforms].filter(p => p.spend > 0).sort((a, b) => b.roi - a.roi)[0];
    const worst = [...mk.platforms].filter(p => p.spend > 0).sort((a, b) => a.roi - b.roi)[0];
    if (best && best.roi > s.roiBenchmark) out.push({ id: 'mk-best', kind: 'opportunity', severity: 'info', source: 'Marketing', view: 'analytics',
      title: `${best.name} returns ${best.roi.toFixed(0)}%, above the ${s.roiBenchmark}% benchmark`, body: `${best.name} turned ${$(best.spend)} of spend into ${$(best.revenue)} revenue at ${$(best.cpa)} per conversion.${worst && worst !== best ? ` ${worst.name} is lowest at ${worst.roi.toFixed(0)}%.` : ''}`,
      metric: 'ROI', value: best.roi.toFixed(0) + '%', change: best.roi - s.roiBenchmark, spark: mk.daily.slice(-14).map(d => d.revenue), confidence: 'High',
      calc: `ROI = (revenue − spend) ÷ spend = (${$(best.revenue)} − ${$(best.spend)}) ÷ ${$(best.spend)} = ${best.roi.toFixed(0)}%`,
      action: worst && worst !== best ? `Move 10–20% of ${worst.name} budget to ${best.name} and watch CPA for two weeks.` : `Raise ${best.name} budget in steps while CPA holds.` });
    if (worst && worst.roi < s.roiBenchmark * 0.6 && worst !== best) out.push({ id: 'mk-worst', kind: 'risk', severity: 'warning', source: 'Marketing', view: 'analytics',
      title: `${worst.name} is below benchmark at ${worst.roi.toFixed(0)}% ROI`, body: `${$(worst.spend)} spent for ${$(worst.revenue)} revenue. CTR ${worst.ctr.toFixed(2)}%, conversion rate ${worst.cvr.toFixed(2)}%.`,
      metric: 'ROI', value: worst.roi.toFixed(0) + '%', change: worst.roi - s.roiBenchmark, impact: worst.spend, confidence: 'High', calc: `ROI = (revenue − spend) ÷ spend = (${$(worst.revenue)} − ${$(worst.spend)}) ÷ ${$(worst.spend)} = ${worst.roi.toFixed(0)}%`, action: `Cut the weakest ${worst.name} campaigns or change targeting before the next budget cycle.` });
    if (mk.weekendCpa && mk.weekdayCpa && mk.weekendCpa < mk.weekdayCpa * 0.9) { const ch = pct(mk.weekendCpa, mk.weekdayCpa); out.push({ id: 'mk-weekend', kind: 'opportunity', severity: 'info', source: 'Marketing', view: 'dashboard',
      title: `Weekend conversions cost ${Math.abs(ch * 100).toFixed(0)}% less`, body: `A weekend conversion costs ${$(mk.weekendCpa)} against ${$(mk.weekdayCpa)} on weekdays, yet weekend spend is ${$(mk.weekday[6].spend)} a day against ${$(mk.weekday[3].spend)} midweek.`,
      metric: 'Weekend CPA', value: $(mk.weekendCpa), change: ch * 100, spark: mk.weekday.map(w => w.cpa), action: 'Test a 30% weekend budget increase for two weeks.' }); }
    const rc = pct(mk.roi, mk.prevRoi);
    if (mk.p.spend && mk.p.spend > mk.t.spend * 0.2 && Math.abs(mk.roi - mk.prevRoi) > 15) out.push({ id: 'mk-roi-trend', kind: 'performance', severity: mk.roi > mk.prevRoi ? 'success' : 'warning', source: 'Marketing', view: 'reports',
      title: `Marketing ROI ${mk.roi > mk.prevRoi ? 'improved' : 'slipped'} to ${mk.roi.toFixed(0)}%`, body: `Previous ${s.range} days: ${mk.prevRoi.toFixed(0)}%. Spend ${$(mk.t.spend)} (${pct(mk.t.spend, mk.p.spend) >= 0 ? '+' : ''}${(pct(mk.t.spend, mk.p.spend) * 100).toFixed(0)}%).`,
      metric: 'ROI', value: mk.roi.toFixed(0) + '%', change: rc * 100, spark: mk.daily.slice(-21).map(d => d.spend ? (d.revenue - d.spend) / d.spend * 100 : 0), action: mk.roi > mk.prevRoi ? 'Note which campaigns drove it and protect their budgets.' : 'Review the campaigns whose ROI fell most.' });
  }
  if (fin) {
    if (fin.overdue > 0) out.push({ id: 'fin-overdue', kind: 'risk', severity: fin.overdue > fin.outstanding * 0.4 ? 'critical' : 'warning', source: 'Invoices', view: 'reports',
      title: `${fin.overdueList.length} invoices overdue, ${$(fin.overdue)} outstanding`, body: `Oldest: ${fin.overdueList.slice(0, 3).map(r => `${str(r.client)} ${$(num(r.amount))} (${num(r.daysOutstanding)} days late)`).join('; ')}.`,
      metric: 'Overdue', value: $(fin.overdue), impact: fin.overdue, confidence: 'High', calc: `Sum of ${fin.overdueList.length} unpaid invoices whose due date is before today; days late = today − due date`, action: 'Send reminders today and escalate anything over 30 days.' });
    if (fin.dtp.length >= 4) { const a = fin.dtp.slice(-3), b = fin.dtp.slice(-6, -3); const ra = sum(a, z => z.days) / a.length, rb = b.length ? sum(b, z => z.days) / b.length : ra; if (ra > rb * 1.12) out.push({ id: 'fin-dtp', kind: 'risk', severity: 'warning', source: 'Invoices', view: 'reports',
      title: `Clients are paying slower: ${ra.toFixed(0)} days on average`, body: `Average days to pay rose from ${rb.toFixed(0)} to ${ra.toFixed(0)} over the last quarter.`, metric: 'Days to pay', value: ra.toFixed(0), change: pct(ra, rb) * 100, spark: fin.dtp.map(z => z.days), action: 'Tighten terms for the slowest clients or offer an early-payment discount.' }); }
  }
  if (cus) {
    const worst = [...cus.segments].filter(g => g.count >= 10).sort((a, b) => b.churnRate - a.churnRate)[0];
    if (worst && worst.churnRate > cus.churnRate * 1.15) out.push({ id: 'cus-churn', kind: 'risk', severity: worst.churnRate > 0.25 ? 'critical' : 'warning', source: 'Customers', view: 'analytics',
      title: `${worst.name} churn is ${(worst.churnRate * 100).toFixed(0)}%`, body: `${worst.churned} of ${worst.count} ${worst.name} customers have churned, against ${(cus.churnRate * 100).toFixed(0)}% overall. Average lifetime value in this segment is ${$(worst.ltv)}.`,
      metric: 'Churn', value: (worst.churnRate * 100).toFixed(0) + '%', change: (worst.churnRate - cus.churnRate) * 100, confidence: worst.count >= 30 ? 'High' : 'Medium', calc: `Churned ÷ all customers in the segment = ${worst.churned} ÷ ${worst.count}; churned = CRM status says so, or no order for 120+ days`, action: `Schedule reviews with the at-risk ${worst.name} accounts this month.` });
  }
  const rm = x.revenueMonthly.filter(m => !isNaN(m.revenue) && m.revenue > 0);
  const hit = rm.filter(m => m.revenue >= s.monthlyTarget);
  if (rm.length >= 2 && hit.length && hit[hit.length - 1] === rm[rm.length - 2]) out.push({ id: 'rev-target', kind: 'milestone', severity: 'success', source: 'Revenue', view: 'dashboard',
    title: `${rm[rm.length - 2].month} beat the revenue target`, body: `${$(rm[rm.length - 2].revenue)} against a ${$(s.monthlyTarget)} target. ${hit.length} of the last ${rm.length} months were on target.`, metric: 'Revenue', value: $(rm[rm.length - 2].revenue), spark: rm.map(m => m.revenue), action: 'Write down what was different that month and repeat it.' });
  if (x.forecast && x.forecast.next < s.monthlyTarget && rm.length) out.push({ id: 'rev-forecast', kind: 'risk', severity: 'warning', source: 'Revenue', view: 'analytics',
    title: `Next month is on course for ${$(x.forecast.next)}, under target`, body: `At the current trend (${x.forecast.slope >= 0 ? '+' : '-'}${$(Math.abs(x.forecast.slope))} a month), next month lands ${$(s.monthlyTarget - x.forecast.next)} short of the ${$(s.monthlyTarget)} target.`, metric: 'Forecast', value: $(x.forecast.next), impact: s.monthlyTarget - x.forecast.next, confidence: 'Medium', calc: `Straight-line trend through the last ${x.forecast.months} complete months; 90% of outcomes within ±${$(x.forecast.band)}`, action: 'Bring forward pipeline or campaign spend to close the gap.' });
  const order = { critical: 0, warning: 1, info: 2, success: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

/** Compact, model-ready summary for the AI assistant (no raw rows). */
export function digest(m: Model) {
  const r = (n: number) => Math.round(n);
  return {
    asOf: m.asOf, periodDays: m.rangeDays, sources: m.sources,
    revenueByMonth: m.revenueMonthly.filter(x => !isNaN(x.revenue)).map(x => ({ month: x.month, revenue: x.revenue, target: x.target })),
    forecastNextMonth: m.forecast?.next,
    marketing: m.marketing && { totals: { spend: r(m.marketing.t.spend), revenue: r(m.marketing.t.revenue), conversions: r(m.marketing.t.conversions), roiPct: r(m.marketing.roi) }, previous: { spend: r(m.marketing.p.spend), revenue: r(m.marketing.p.revenue), roiPct: r(m.marketing.prevRoi) },
      platforms: m.marketing.platforms.map(p => ({ platform: p.name, spend: r(p.spend), revenue: r(p.revenue), conversions: r(p.conversions), roiPct: r(p.roi), cpa: +p.cpa.toFixed(2), ctrPct: +p.ctr.toFixed(2) })),
      campaigns: m.marketing.campaigns.slice(0, 15).map(c => ({ campaign: c.name, platform: c.platform, spend: r(c.spend), revenue: r(c.revenue), roiPct: r(c.roi), cpa: +c.cpa.toFixed(2) })),
      weekendCpa: +m.marketing.weekendCpa.toFixed(2), weekdayCpa: +m.marketing.weekdayCpa.toFixed(2), revenueEstimated: m.marketing.estimated },
    website: m.web && { sessions: r(m.web.t.sessions), prevSessions: r(m.web.p.sessions), bounceRatePct: +m.web.t.bounce.toFixed(1), conversions: r(m.web.t.conversions),
      sources: m.web.sources.slice(0, 8).map(s => ({ source: s.name, sessions: r(s.sessions), prevSessions: r(s.prev.sessions), bouncePct: +s.bounce.toFixed(1) })),
      pages: m.web.pages.slice(0, 8).map(p => ({ page: p.name, sessions: r(p.sessions), bouncePct: +p.bounce.toFixed(1), conversions: r(p.conversions) })), anomalies: m.web.anomalies.map(a => ({ source: a.source, changePct: r(a.change * 100) })) },
    invoices: m.finance && { invoiced: r(m.finance.invoiced), collected: r(m.finance.collected), outstanding: r(m.finance.outstanding), overdue: r(m.finance.overdue), aging: m.finance.aging.map(a => ({ bucket: a.label, amount: r(a.amount), count: a.count })),
      daysToPayByMonth: m.finance.dtp.slice(-6).map(d => ({ month: d.month, days: r(d.days) })), topClients: m.finance.clients.slice(0, 8).map(c => ({ client: c.name, invoiced: r(c.invoiced), overdue: r(c.overdue) })),
      overdueInvoices: m.finance.overdueList.slice(0, 10).map(o => ({ invoice: str(o.invoiceNumber), client: str(o.client), amount: num(o.amount), days: num(o.daysOutstanding) })) },
    customers: m.customers && { total: m.customers.total, active: m.customers.active, churnRatePct: r(m.customers.churnRate * 100), avgLifetimeValue: r(m.customers.ltv), segments: m.customers.segments.map(g => ({ segment: g.name, customers: g.count, churnPct: r(g.churnRate * 100), ltv: r(g.ltv) })) },
    combined: { relationships: m.data.relations.map(r => ({ from: `${r.a.type}.${r.a.field}`, to: `${r.b.type}.${r.b.field}`, method: r.method, matched: `${r.matched}/${r.of}`, cardinality: r.cardinality })),
      campaignJourney: m.data.campaigns?.map(c => ({ campaign: c.campaign, adClicks: r(c.clicks), taggedSessions: r(c.sessions), taggedPct: r(c.tagged * 100), keyEvents: r(c.keyEvents), revenue: r(c.revenue), revenuePerSession: +c.revPerSession.toFixed(2) })),
      customer360: m.data.customers360?.map(c => ({ client: c.client, crmName: c.crmName, segment: c.segment, crmStatus: c.status, lastOrder: c.lastOrder, invoiced: r(c.invoiced), overdue: r(c.overdue), flag: c.flag })),
      spendVsPaidSessionsCorrelation: m.data.spendTrafficR === null ? null : +m.data.spendTrafficR.toFixed(2) },
    campaignReport: m.campaign && { summary: m.campaign.summary,
      channels: m.campaign.channels.map(c => ({ channel: c.group, paid: c.paid, sessions: r(c.sessions), changePct: r(c.change * 100), keyEvents: r(c.keyEvents), convRatePct: +(c.convRate * 100).toFixed(2), spend: r(c.spend), revenue: r(c.revenue), roas: c.roas && +c.roas.toFixed(2), cpaPerKeyEvent: c.cpa && +c.cpa.toFixed(2) })),
      blended: { spend: r(m.campaign.blended.spend), revenue: r(m.campaign.blended.revenue), roas: +m.campaign.blended.roas.toFixed(2), keyEvents: r(m.campaign.blended.keyEvents), platformConversions: r(m.campaign.blended.platformConversions), gaPaidKeyEvents: r(m.campaign.blended.gaPaidKeyEvents) },
      wentWell: m.campaign.well.map(f => `${f.title}. ${f.detail}`), wentWrong: m.campaign.wrong.map(f => `${f.title}. ${f.detail}`), actions: m.campaign.actions },
    insights: m.insights.map(i => ({ severity: i.severity, title: i.title, detail: i.body, action: i.action })),
  };
}

/**
 * Explore: one fact table across paid media, GA4, and organic social, sliced by time grain,
 * date range, channel group and campaign. Every control re-aggregates from the facts, so any
 * change flows straight into every visual (the Power BI slicer model).
 * Also: a small natural-language parser ("what happened during the week of Nov 2", "hourly last
 * 3 days for paid social") that sets the view, and a narrative writer for the selected period.
 */
import type { DocumentRecord, Row } from './types';
import { channelGroup, platformGroup, PAID, type ChannelGroup } from './campaign';
import { addDays, bucketLabel, bucketOf, daysBetween, fmtDay, isHourly, type Grain } from './time';

export const GROUPS: ChannelGroup[] = ['Paid Search', 'Paid Social', 'Display', 'Email', 'Organic Search', 'Organic Social', 'Referral', 'Direct', 'Unassigned'];
export type MetricKey = 'sessions' | 'keyEvents' | 'spend' | 'revenue' | 'roas' | 'convRate' | 'cpa' | 'clicks' | 'engagements';
export const METRICS: { key: MetricKey; label: string; money?: boolean; pct?: boolean; ratio?: boolean; from: string }[] = [
  { key: 'sessions', label: 'Sessions', from: 'GA4' }, { key: 'keyEvents', label: 'Key events', from: 'GA4' }, { key: 'convRate', label: 'Conversion rate', pct: true, from: 'GA4' },
  { key: 'spend', label: 'Spend', money: true, from: 'Ad platforms' }, { key: 'revenue', label: 'Revenue', money: true, from: 'Ad platforms' }, { key: 'roas', label: 'ROAS', ratio: true, from: 'Ad platforms' },
  { key: 'cpa', label: 'Cost per key event', money: true, from: 'Ads + GA4' }, { key: 'clicks', label: 'Ad clicks', from: 'Ad platforms' }, { key: 'engagements', label: 'Social engagements', from: 'Organic social' },
];
export type Breakdown = 'group' | 'type' | 'campaign' | 'none';
export interface Fact { date: string; hour: number | null; group: ChannelGroup; campaign: string; sessions: number; keyEvents: number; spend: number; clicks: number; revenue: number; engagements: number }
export interface Facts { daily: Fact[]; hourly: Fact[]; from: string; to: string; hourFrom: string | null; hourTo: string | null; campaigns: string[]; groups: ChannelGroup[] }
export interface ExploreView { grain: Grain; from: string; to: string; groups: ChannelGroup[]; campaign: string | null; metric: MetricKey; breakdown: Breakdown }
export interface Totals { sessions: number; keyEvents: number; spend: number; clicks: number; revenue: number; engagements: number; roas: number; convRate: number; cpa: number }

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);
const zero = (): Omit<Totals, 'roas' | 'convRate' | 'cpa'> => ({ sessions: 0, keyEvents: 0, spend: 0, clicks: 0, revenue: 0, engagements: 0 });
const finish = (t: ReturnType<typeof zero>): Totals => ({ ...t, roas: t.spend ? t.revenue / t.spend : 0, convRate: t.sessions ? t.keyEvents / t.sessions : 0, cpa: t.keyEvents && t.spend ? t.spend / t.keyEvents : 0 });
export const metricOf = (t: Totals, m: MetricKey) => t[m];

export function buildFacts(docs: DocumentRecord[]): Facts {
  const daily: Fact[] = [], hourly: Fact[] = [];
  const covered = new Map<string, Set<string>>();
  for (const d of docs) for (const r of d.rows) if (!isHourly(r)) { const s = covered.get(d.documentType) ?? new Set<string>(); s.add(str(r.date).slice(0, 10)); covered.set(d.documentType, s); }
  const push = (r: Row, type: string, f: Fact) => { if (isHourly(r)) { hourly.push(f); if (!covered.get(type)?.has(f.date)) daily.push({ ...f, hour: null }); } else daily.push(f); };
  for (const d of docs) for (const r of d.rows) {
    const date = str(r.date).slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(date)) continue;
    const hour = isHourly(r) ? (r.hour as number) : null;
    if (d.documentType === 'website-analytics') { const c = str(r.campaign); push(r, d.documentType, { date, hour, group: channelGroup(str(r.source)), campaign: c && !/^\(/.test(c) ? c : '', sessions: num(r.sessions), keyEvents: num(r.conversions), spend: 0, clicks: 0, revenue: 0, engagements: 0 }); }
    else if (d.documentType === 'marketing-online') push(r, d.documentType, { date, hour, group: platformGroup(str(r.platform)), campaign: str(r.campaign), sessions: 0, keyEvents: 0, spend: num(r.spend), clicks: num(r.clicks), revenue: num(r.revenue), engagements: 0 });
    else if (d.documentType === 'organic-social') daily.push({ date, hour: null, group: 'Organic Social', campaign: '', sessions: 0, keyEvents: 0, spend: 0, clicks: 0, revenue: 0, engagements: num(r.engagements) });
  }
  const span = (xs: Fact[]) => { let lo = '', hi = ''; for (const f of xs) { if (!lo || f.date < lo) lo = f.date; if (f.date > hi) hi = f.date; } return [lo, hi]; };
  const dates = span(daily), hd = span(hourly);
  return { daily, hourly, from: dates[0], to: dates[1], hourFrom: hd[0] || null, hourTo: hd[1] || null,
    campaigns: [...new Set(daily.filter(f => f.spend > 0 && f.campaign).map(f => f.campaign))].sort(), groups: GROUPS.filter(g => daily.some(f => f.group === g)) };
}

export function aggregate(F: Facts, v: ExploreView) {
  const facts = v.grain === 'hour' ? F.hourly : F.daily;
  const inRange = (f: Fact, a: string, b: string) => f.date >= a && f.date <= b;
  const match = (f: Fact) => (!v.groups.length || v.groups.includes(f.group)) && (!v.campaign || f.campaign === v.campaign);
  const span = daysBetween(v.from, v.to) + 1, pFrom = addDays(v.from, -span), pTo = addDays(v.from, -1);
  const cur = facts.filter(f => inRange(f, v.from, v.to) && match(f)), prev = (v.grain === 'hour' ? F.hourly : F.daily).filter(f => inRange(f, pFrom, pTo) && match(f));
  const add = (t: ReturnType<typeof zero>, f: Fact) => { t.sessions += f.sessions; t.keyEvents += f.keyEvents; t.spend += f.spend; t.clicks += f.clicks; t.revenue += f.revenue; t.engagements += f.engagements; };
  const tot = (xs: Fact[]) => { const t = zero(); xs.forEach(f => add(t, f)); return finish(t); };
  const topCamps = v.breakdown === 'campaign' ? [...cur.reduce((m, f) => (f.campaign ? m.set(f.campaign, (m.get(f.campaign) ?? 0) + f.spend + f.sessions) : m), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]) : [];
  const seriesOf = (f: Fact) => v.breakdown === 'group' ? f.group : v.breakdown === 'type' ? (PAID.includes(f.group) ? 'Paid' : 'Organic') : v.breakdown === 'campaign' ? (topCamps.includes(f.campaign) ? f.campaign : f.campaign ? 'Other campaigns' : 'No campaign') : 'Total';
  // every bucket in range, so gaps show as zero instead of disappearing
  const keys: string[] = [];
  if (v.grain === 'hour') for (let d = v.from; d <= v.to; d = addDays(d, 1)) for (let h = 0; h < 24; h++) keys.push(bucketOf(d, h, 'hour'));
  else { const seen = new Set<string>(); for (let d = v.from; d <= v.to; d = addDays(d, 1)) { const k = bucketOf(d, null, v.grain); if (!seen.has(k)) { seen.add(k); keys.push(k); } } }
  const cells = new Map<string, Map<string, ReturnType<typeof zero>>>();
  for (const f of cur) { const k = bucketOf(f.date, f.hour, v.grain); let row = cells.get(k); if (!row) cells.set(k, (row = new Map())); const s = seriesOf(f); let t = row.get(s); if (!t) row.set(s, (t = zero())); add(t, f); }
  const seriesSet = new Set<string>(); cells.forEach(r => r.forEach((_, s) => seriesSet.add(s)));
  const order = v.breakdown === 'group' ? GROUPS : v.breakdown === 'type' ? ['Paid', 'Organic'] : v.breakdown === 'campaign' ? [...topCamps, 'Other campaigns', 'No campaign'] : ['Total'];
  const series = order.filter(s => seriesSet.has(s)).filter(s => [...cells.values()].some(r => { const t = r.get(s); return t && metricOf(finish(t), v.metric) !== 0; }));
  const buckets = keys.map(k => { const row = cells.get(k); const o: Record<string, string | number> = { key: k, label: bucketLabel(k, v.grain) }; let all = zero();
    for (const s of series) { const t = row?.get(s); o[s] = t ? +metricOf(finish(t), v.metric).toFixed(4) : 0; if (t) { const a = all; a.sessions += t.sessions; a.keyEvents += t.keyEvents; a.spend += t.spend; a.clicks += t.clicks; a.revenue += t.revenue; a.engagements += t.engagements; all = a; } }
    o.total = +metricOf(finish(all), v.metric).toFixed(4); return o; });
  const byGroup = GROUPS.map(g => { const c = cur.filter(f => f.group === g), p = prev.filter(f => f.group === g); return { group: g, paid: PAID.includes(g), cur: tot(c), prev: tot(p), rows: c.length }; }).filter(x => x.rows > 0);
  const cg = new Map<string, Fact[]>(), pg = new Map<string, Fact[]>();
  for (const f of cur) if (f.campaign) { const a = cg.get(f.campaign); if (a) a.push(f); else cg.set(f.campaign, [f]); }
  for (const f of prev) if (f.campaign) { const a = pg.get(f.campaign); if (a) a.push(f); else pg.set(f.campaign, [f]); }
  const camps = [...cg.entries()].map(([c, xs]) => ({ campaign: c, group: xs.find(f => f.spend > 0)?.group ?? xs[0].group, cur: tot(xs), prev: tot(pg.get(c) ?? []) })).sort((a, b) => b.cur.spend - a.cur.spend);
  // weekday × hour heat (hourly data only)
  let heat: number[][] | null = null;
  if (F.hourly.length) { heat = Array.from({ length: 7 }, () => Array(24).fill(0)); const src = F.hourly.filter(match); for (const f of src) { const dow = (new Date(f.date + 'T00:00:00Z').getUTCDay() + 6) % 7; heat[dow][f.hour ?? 0] += v.metric === 'spend' ? f.spend : v.metric === 'revenue' ? f.revenue : v.metric === 'sessions' ? f.sessions : f.keyEvents; } }
  // a comparison is only shown when the data reaches back to the start of the previous period
  const prevOk = !!F.from && (v.grain === 'hour' ? (F.hourFrom ?? '9') : F.from) <= pFrom;
  return { buckets, series, totals: tot(cur), prev: tot(prevOk ? prev : []), prevOk, prevFrom: pFrom, prevTo: pTo, byGroup: prevOk ? byGroup : byGroup.map(g => ({ ...g, prev: tot([]) })), camps, heat, span };
}
export type Agg = ReturnType<typeof aggregate>;

/* ─────────────── narration: text → view ─────────────── */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function parseDate(s: string, asOf: string): string | null {
  s = s.trim().toLowerCase().replace(/(st|nd|rd|th)\b/g, '').replace(/,/g, '');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const y0 = +asOf.slice(0, 4);
  const pick = (mo: number, d: number, y?: number) => { let y1 = y ?? y0; let iso = `${y1}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; if (!y && iso > asOf) { y1--; iso = `${y1}-${iso.slice(5)}`; } return iso; };
  m = s.match(/^([a-z]{3})[a-z]*\.? (\d{1,2})(?: (\d{4}))?$/); if (m && MONTHS.includes(m[1])) return pick(MONTHS.indexOf(m[1]), +m[2], m[3] ? +m[3] : undefined);
  m = s.match(/^(\d{1,2}) ([a-z]{3})[a-z]*(?: (\d{4}))?$/); if (m && MONTHS.includes(m[2])) return pick(MONTHS.indexOf(m[2]), +m[1], m[3] ? +m[3] : undefined);
  m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/); if (m) return pick(+m[1] - 1, +m[2], m[3] ? +m[3] : undefined);
  return null;
}
export interface Parsed { view: Partial<ExploreView>; understood: string[]; question: string }
export function parseAsk(text: string, ctx: { asOf: string; from: string; hourFrom: string | null; campaigns: string[] }): Parsed {
  const q = text.toLowerCase(); const v: Partial<ExploreView> = {}; const u: string[] = [];
  const asOf = ctx.asOf; const weekStart = (d: string) => bucketOf(d, null, 'week');
  // grain
  if (/\b(hourly|by hour|per hour|each hour|hour by hour|hours)\b/.test(q)) v.grain = 'hour';
  else if (/\b(daily|by day|per day|each day|day by day)\b/.test(q)) v.grain = 'day';
  else if (/\b(weekly|by week|per week|week by week)\b/.test(q)) v.grain = 'week';
  else if (/\b(monthly|by month|per month|month by month)\b/.test(q)) v.grain = 'month';
  // period
  const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
  const DT = `(\\d{1,2}(?:st|nd|rd|th)? ${MON}(?: \\d{4})?|${MON}\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{4}-\\d\\d-\\d\\d|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{4})?)`;
  const between = q.match(new RegExp(`(?:between|from)\\s+${DT}\\s+(?:and|to|-|–|until)\\s+${DT}`));
  const weekOf = q.match(/week (?:of|starting|beginning)\s+([a-z0-9 ,/-]+?)(?:\s+(?:by|for|in|on|hourly|daily|weekly|monthly|vs|compared)\b|[?.!]|$)/);
  const lastN = q.match(/(?:last|past|previous)\s+(\d+)\s+(hour|day|week|month)s?/);
  const monthName = q.match(/\b(?:in|during|for|of)?\s*(january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+(\d{4}))?\b/);
  if (between) { const a = parseDate(between[1], asOf), b = parseDate(between[2], asOf); if (a && b) { v.from = a < b ? a : b; v.to = a < b ? b : a; u.push(`${fmtDay(v.from)} – ${fmtDay(v.to)}`); } }
  if (!v.from && weekOf) { const d = parseDate(weekOf[1], asOf); if (d) { v.from = weekStart(d); v.to = addDays(v.from, 6); u.push(`week of ${fmtDay(v.from)}`); v.grain ??= 'day'; } }
  if (!v.from && lastN) { const n = +lastN[1], unit = lastN[2];
    if (unit === 'hour') { const days = Math.max(1, Math.ceil(n / 24)); v.from = addDays(asOf, -(days - 1)); v.to = asOf; v.grain = 'hour'; }
    else { const days = unit === 'day' ? n : unit === 'week' ? n * 7 : n * 30; v.from = addDays(asOf, -(days - 1)); v.to = asOf; v.grain ??= unit === 'month' ? 'week' : 'day'; }
    u.push(`last ${n} ${unit}${n > 1 ? 's' : ''}`); }
  if (!v.from && /\b(yesterday)\b/.test(q)) { v.from = v.to = addDays(asOf, -1); v.grain ??= ctx.hourFrom ? 'hour' : 'day'; u.push('yesterday'); }
  if (!v.from && /\b(today|latest day)\b/.test(q)) { v.from = v.to = asOf; v.grain ??= ctx.hourFrom ? 'hour' : 'day'; u.push(fmtDay(asOf)); }
  if (!v.from && /\b(this week)\b/.test(q)) { v.from = weekStart(asOf); v.to = asOf; v.grain ??= 'day'; u.push('this week'); }
  if (!v.from && /\b(last week|previous week)\b/.test(q)) { v.from = addDays(weekStart(asOf), -7); v.to = addDays(v.from, 6); v.grain ??= 'day'; u.push('last week'); }
  if (!v.from && /\b(this month)\b/.test(q)) { v.from = asOf.slice(0, 8) + '01'; v.to = asOf; v.grain ??= 'day'; u.push('this month'); }
  if (!v.from && /\b(last month|previous month)\b/.test(q)) { const d = new Date(asOf.slice(0, 8) + '01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); v.from = d.toISOString().slice(0, 10); const e = new Date(d); e.setUTCMonth(e.getUTCMonth() + 1); v.to = addDays(e.toISOString().slice(0, 10), -1); v.grain ??= 'day'; u.push('last month'); }
  if (!v.from && !/week (of|starting|beginning)/.test(q)) for (const one of q.matchAll(new RegExp(`\\b${DT}\\b`, 'g'))) { const d = parseDate(one[1], asOf); if (d) { v.from = v.to = d; v.grain ??= ctx.hourFrom && d >= ctx.hourFrom ? 'hour' : 'day'; u.push(fmtDay(d)); break; } }
  if (!v.from && /\b(this year|last 12 months|past year|whole year|full year|the year|all time|everything)\b/.test(q)) { v.from = ctx.from; v.to = asOf; v.grain ??= 'month'; u.push('the whole year'); }
  if (!v.from && monthName) { const mi = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(monthName[1]); let y = monthName[2] ? +monthName[2] : +asOf.slice(0, 4); let f = `${y}-${String(mi + 1).padStart(2, '0')}-01`; if (!monthName[2] && f > asOf) { y--; f = `${y}-${f.slice(5)}`; } const e = new Date(f + 'T00:00:00Z'); e.setUTCMonth(e.getUTCMonth() + 1); v.from = f; v.to = [addDays(e.toISOString().slice(0, 10), -1), asOf].sort()[0]; v.grain ??= 'day'; u.push(new Date(f + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })); }
  if (v.from && v.from < ctx.from) v.from = ctx.from; if (v.to && v.to > asOf) v.to = asOf;
  if (v.grain === 'hour' && ctx.hourFrom && v.from && v.from < ctx.hourFrom) { u.push(`hourly data starts ${fmtDay(ctx.hourFrom)}`); v.from = ctx.hourFrom; if (v.to && v.to < v.from) v.to = v.from; }
  if (v.grain) u.unshift(v.grain === 'hour' ? 'hourly' : v.grain === 'day' ? 'daily' : v.grain + 'ly');
  // metric
  const metric: [RegExp, MetricKey][] = [[/\broas\b|return on (ad )?spend/, 'roas'], [/cost per|\bcpa\b/, 'cpa'], [/conversion rate|conv(\.|ersion)? ?%/, 'convRate'], [/key events?|conversions?|leads|sign ?ups/, 'keyEvents'], [/\b(spend|cost|budget)\b/, 'spend'], [/revenue|sales/, 'revenue'], [/engagement|likes|comments/, 'engagements'], [/\bclicks?\b/, 'clicks'], [/sessions|traffic|visits|visitors/, 'sessions']];
  for (const [re, k] of metric) if (re.test(q)) { v.metric = k; u.push(METRICS.find(m => m.key === k)!.label.toLowerCase()); break; }
  // breakdown + filters
  if (/by campaign|per campaign|campaigns/.test(q)) v.breakdown = 'campaign';
  else if (/paid (vs|versus|and) organic|organic (vs|versus|and) paid/.test(q)) v.breakdown = 'type';
  else if (/by channel|per channel|channels/.test(q)) v.breakdown = 'group';
  const gs = GROUPS.filter(g => q.includes(g.toLowerCase()));
  if (!gs.length) { if (/\bseo\b|organic search|google organic/.test(q)) gs.push('Organic Search'); if (/\bsocial\b/.test(q) && /organic/.test(q)) gs.push('Organic Social'); else if (/\bsocial\b/.test(q) && /paid/.test(q)) gs.push('Paid Social'); if (/\bemail|newsletter/.test(q)) gs.push('Email'); if (/\bdisplay\b/.test(q)) gs.push('Display'); if (/\breferral/.test(q)) gs.push('Referral'); if (/paid search|google ads/.test(q)) gs.push('Paid Search'); }
  if (/\bonly paid\b|\bpaid only\b|paid channels/.test(q)) gs.push(...PAID);
  if (gs.length) { v.groups = [...new Set(gs)]; u.push(v.groups.join(', ')); }
  const camp = ctx.campaigns.find(c => q.includes(c.toLowerCase()));
  if (camp) { v.campaign = camp; u.push(camp); }
  return { view: v, understood: u, question: text };
}

/* ─────────────── narrative for the selected period ─────────────── */
export function narrate(v: ExploreView, a: Agg, fmt: { money: (n: number) => string; n: (n: number) => string }, hints: { lastDays: string; text: string }[] = []) {
  const ch = (c: number, p: number) => (p ? `${c >= p ? '+' : '−'}${Math.abs((c / p - 1) * 100).toFixed(0)}%` : a.prevOk ? 'new' : 'no earlier data to compare');
  const period = v.from === v.to ? fmtDay(v.from) : `${fmtDay(v.from)} – ${fmtDay(v.to)}`;
  const t = a.totals, p = a.prev, out: string[] = [];
  const scope = [v.groups.length ? v.groups.join(' + ') : '', v.campaign ?? ''].filter(Boolean).join(' · ');
  out.push(`**${period}${scope ? ` · ${scope}` : ''}**: ${t.sessions ? `${fmt.n(t.sessions)} sessions (${p.sessions ? `${ch(t.sessions, p.sessions)} vs the previous ${a.span} day${a.span > 1 ? 's' : ''}` : ch(t.sessions, p.sessions)}) and ${fmt.n(t.keyEvents)} key events (${(t.convRate * 100).toFixed(2)}% conversion)` : 'no site sessions in this selection'}${t.spend ? `; ${fmt.money(t.spend)} ad spend returned ${fmt.money(t.revenue)} (${t.roas.toFixed(2)}× ROAS${p.roas ? ', ' + ch(t.roas, p.roas) : ''})` : ''}.`);
  const movers = a.byGroup.filter(g => g.prev.sessions > 50 && g.cur.sessions > 0).map(g => ({ g: g.group, c: g.cur.sessions / g.prev.sessions - 1, cur: g.cur.sessions })).sort((x, y) => x.c - y.c);
  if (movers.length) { const dn = movers[0], up = movers[movers.length - 1];
    if (dn.c < -0.08) out.push(`Biggest fall: **${dn.g}** sessions ${(dn.c * 100).toFixed(0)}%.`);
    if (up.c > 0.08) out.push(`Biggest rise: **${up.g}** ${(up.c * 100).toFixed(0) === '0' ? '' : '+'}${(up.c * 100).toFixed(0)}%.`); }
  const top = [...a.buckets].sort((x, y) => (y.total as number) - (x.total as number))[0];
  const metricLabel = METRICS.find(m => m.key === v.metric)!.label.toLowerCase();
  if (top && (top.total as number) > 0 && a.buckets.length > 1) out.push(`Peak ${v.grain === 'hour' ? 'hour' : v.grain}: **${bucketLabel(String(top.key), v.grain, true)}** for ${metricLabel}.`);
  const best = a.camps.filter(c => c.cur.spend > 100).sort((x, y) => y.cur.roas - x.cur.roas);
  if (best.length > 1) out.push(`Best campaign: **${best[0].campaign}** at ${best[0].cur.roas.toFixed(2)}×; weakest: ${best[best.length - 1].campaign} at ${best[best.length - 1].cur.roas.toFixed(2)}×.`);
  for (const h of hints) if (v.to >= h.lastDays) out.push(h.text);
  return out.join(' ');
}

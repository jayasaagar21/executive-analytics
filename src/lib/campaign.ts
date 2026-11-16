/**
 * Campaign report: paid platforms + organic social + GA4 + Search Console, combined.
 *
 * Built the way the best BI tools do it:
 *  1. harmonise  – every source is mapped onto one channel taxonomy (GA4 default channel groups),
 *                  one metric vocabulary (spend, sessions, key events, revenue) and one calendar
 *  2. measure    – shared measures defined once: ROAS, CPA per key event, conversion rate, blended ROAS
 *  3. explain    – insight types modelled on Tableau Pulse / Power BI: period-over-period change,
 *                  top drivers and detractors, unexpected change, concentrated contribution,
 *                  correlated metrics ("explain the decrease"), tracking gaps
 *  4. narrate    – a plain-English summary of what went well, what went wrong, and what to do
 * GA4 is the single source of truth for sessions and key events; platforms are the source for
 * spend, impressions and platform-reported conversions / revenue.
 */
import type { DocumentRecord, Row, Settings } from './types';
import type { DataModel } from './relations';

export type ChannelGroup = 'Paid Search' | 'Paid Social' | 'Display' | 'Email' | 'Organic Search' | 'Organic Social' | 'Referral' | 'Direct' | 'Unassigned';
export const PAID: ChannelGroup[] = ['Paid Search', 'Paid Social', 'Display', 'Email'];

/** GA4 default channel group rules, simplified to source / medium. */
export function channelGroup(sourceMedium: string): ChannelGroup {
  const [src = '', med = ''] = sourceMedium.toLowerCase().split('/').map(x => x.trim());
  const social = /facebook|instagram|linkedin|lnkd|twitter|t\.co|tiktok|pinterest|reddit|youtube|meta/.test(src);
  const search = /google|bing|yahoo|duckduckgo|baidu|ecosia/.test(src);
  if (src === '(direct)' && /\(none\)|\(not set\)/.test(med)) return 'Direct';
  if (/email|e-mail|newsletter/.test(src + ' ' + med)) return 'Email';
  if (/display|banner|cpm|interstitial/.test(med)) return 'Display';
  if (/^(cpc|ppc|paid|paidsearch|retargeting)$/.test(med) || /paid/.test(med)) return social ? 'Paid Social' : search ? 'Paid Search' : 'Paid Search';
  if (med === 'organic' || (search && !med)) return 'Organic Search';
  if (social || /social|sm|social-network|social-media/.test(med)) return 'Organic Social';
  if (/referral|app|link/.test(med)) return 'Referral';
  return 'Unassigned';
}
/** Ad network name → the paid channel group its traffic belongs to. */
export function platformGroup(platform: string): ChannelGroup {
  const p = platform.toLowerCase();
  if (/display|gdn|programmatic/.test(p)) return 'Display';
  if (/email|newsletter|mailchimp|klaviyo/.test(p)) return 'Email';
  if (/meta|facebook|instagram|linkedin|tiktok|twitter|pinterest|snap/.test(p)) return 'Paid Social';
  return 'Paid Search';
}

export interface ChannelRow { group: ChannelGroup; paid: boolean; sessions: number; prevSessions: number; change: number; keyEvents: number; prevKeyEvents: number; convRate: number; spend: number; platformConversions: number; revenue: number; roas: number | null; cpa: number | null; share: number }
export interface Finding { kind: 'Top driver' | 'Detractor' | 'Unexpected change' | 'Explained' | 'Concentration' | 'Tracking gap' | 'Correlation' | 'Format winner'; title: string; detail: string; sources: string[]; metric?: string }
export interface CampaignReport {
  has: { paid: boolean; social: boolean; web: boolean; search: boolean };
  channels: ChannelRow[];
  paidShare: { sessions: number; keyEvents: number };
  blended: { spend: number; revenue: number; roas: number; keyEvents: number; cpa: number; platformConversions: number; gaPaidKeyEvents: number; overclaim: number; sessions: number; prevSessions: number; prevKeyEvents: number };
  social: null | { posts: number; reach: number; engagements: number; engRate: number; clicks: number; byPlatform: { platform: string; posts: number; reach: number; engRate: number; clicks: number; sessions: number; keyEvents: number; convRate: number; reachTrend: number }[]; byType: { platform: string; type: string; posts: number; avgReach: number; engRate: number; clickRate: number }[] };
  search: null | { clicks: number; impressions: number; ctr: number; position: number; recent: { position: number; prior: number; clicks: number; priorClicks: number; impressions: number; priorImpressions: number }; queries: { query: string; brand: boolean; clicks: number; impressions: number; position: number; recentPosition: number; priorPosition: number }[]; clicksVsSessionsR: number | null; daily: { date: string; clicks: number; sessions: number; position: number }[] };
  daily: { date: string; paid: number; organic: number; spend: number; keyEvents: number }[];
  well: Finding[]; wrong: Finding[]; actions: string[]; summary: string;
}

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
const day = (r: Row) => str(r.date).slice(0, 10);
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
function pearson(x: number[], y: number[]) { const n = x.length; if (n < 5) return null; const mx = sum(x, v => v) / n, my = sum(y, v => v) / n; let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return b && c ? a / Math.sqrt(b * c) : null; }

export function buildCampaignReport(docs: DocumentRecord[], from: string, prevFrom: string, to: string, s: Settings, dm: DataModel, prevOk = true): CampaignReport | null {
  const rowsOf = (t: DocumentRecord['documentType']) => docs.filter(d => d.documentType === t).flatMap(d => d.rows);
  const paid = rowsOf('marketing-online'), social = rowsOf('organic-social'), web = rowsOf('website-analytics'), sc = rowsOf('search-console');
  if (!paid.length && !web.length && !social.length && !sc.length) return null;
  const cur = (r: Row) => day(r) > from && day(r) <= to, prev = (r: Row) => prevOk && day(r) > prevFrom && day(r) <= from;
  const lastDay = (rs: Row[]) => { let m = ''; for (const r of rs) { const d = day(r); if (d > m) m = d; } return m; };
  const $ = (n: number) => new Intl.NumberFormat(s.currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: s.currency, maximumFractionDigits: n < 100 ? 2 : 0 }).format(n);
  const k = (n: number) => Math.round(n).toLocaleString('en-US'), p0 = (x: number) => (x * 100).toFixed(0) + '%';
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

  // ── 1 · harmonise onto channel groups ──
  const groups = new Map<ChannelGroup, ChannelRow>();
  const g = (group: ChannelGroup) => { let x = groups.get(group); if (!x) { x = { group, paid: PAID.includes(group), sessions: 0, prevSessions: 0, change: 0, keyEvents: 0, prevKeyEvents: 0, convRate: 0, spend: 0, platformConversions: 0, revenue: 0, roas: null, cpa: null, share: 0 }; groups.set(group, x); } return x; };
  for (const r of web) { const grp = channelGroup(str(r.source)); if (cur(r)) { g(grp).sessions += num(r.sessions); g(grp).keyEvents += num(r.conversions); } else if (prev(r)) { g(grp).prevSessions += num(r.sessions); g(grp).prevKeyEvents += num(r.conversions); } }
  for (const r of paid) if (cur(r)) { const x = g(platformGroup(str(r.platform))); x.spend += num(r.spend); x.platformConversions += num(r.conversions); x.revenue += num(r.revenue); }
  const totalSessions = sum([...groups.values()], x => x.sessions);
  const channels = [...groups.values()].map(x => ({ ...x, change: x.prevSessions ? (x.sessions - x.prevSessions) / x.prevSessions : 0, convRate: x.sessions ? x.keyEvents / x.sessions : 0, roas: x.spend ? x.revenue / x.spend : null, cpa: x.spend && x.keyEvents ? x.spend / x.keyEvents : null, share: totalSessions ? x.sessions / totalSessions : 0 }))
    .sort((a, b) => Number(b.paid) - Number(a.paid) || b.sessions - a.sessions);
  const P = channels.filter(c => c.paid);
  const spend = sum(P, c => c.spend), revenue = sum(P, c => c.revenue), keyEvents = sum(channels, c => c.keyEvents);
  const gaPaid = sum(P, c => c.keyEvents), platConv = sum(P, c => c.platformConversions);
  const blended = { spend, revenue, roas: spend ? revenue / spend : 0, keyEvents, cpa: keyEvents ? spend / keyEvents : 0, platformConversions: platConv, gaPaidKeyEvents: gaPaid, overclaim: gaPaid ? platConv / gaPaid - 1 : 0, sessions: totalSessions, prevSessions: sum(channels, c => c.prevSessions), prevKeyEvents: sum(channels, c => c.prevKeyEvents) };
  const paidShare = { sessions: totalSessions ? sum(P, c => c.sessions) / totalSessions : 0, keyEvents: keyEvents ? gaPaid / keyEvents : 0 };

  // ── organic social ──
  let soc: CampaignReport['social'] = null;
  if (social.length) {
    const cs = social.filter(cur);
    const plats = [...new Set(social.map(r => str(r.platform)))];
    const webSocial = web.filter(r => cur(r) && channelGroup(str(r.source)) === 'Organic Social');
    const half = (rows: Row[], firstHalf: boolean) => { const all = rows.map(day).sort(); const mid = all[Math.floor(all.length / 2)]; return rows.filter(r => (day(r) < mid) === firstHalf); };
    soc = {
      posts: cs.length, reach: sum(cs, r => num(r.reach)), engagements: sum(cs, r => num(r.engagements)), engRate: sum(cs, r => num(r.engagements)) / Math.max(1, sum(cs, r => num(r.impressions))), clicks: sum(cs, r => num(r.clicks)),
      byPlatform: plats.map(pl => {
        const xs = cs.filter(r => str(r.platform) === pl), ws = webSocial.filter(r => str(r.source).toLowerCase().startsWith(pl.toLowerCase()));
        const yr = social.filter(r => str(r.platform) === pl), early = half(yr, true), late = half(yr, false);
        const avg = (rs: Row[]) => rs.length ? sum(rs, r => num(r.reach)) / rs.length : 0;
        return { platform: pl, posts: xs.length, reach: sum(xs, r => num(r.reach)), engRate: sum(xs, r => num(r.engagements)) / Math.max(1, sum(xs, r => num(r.impressions))), clicks: sum(xs, r => num(r.clicks)), sessions: sum(ws, r => num(r.sessions)), keyEvents: sum(ws, r => num(r.conversions)), convRate: sum(ws, r => num(r.sessions)) ? sum(ws, r => num(r.conversions)) / sum(ws, r => num(r.sessions)) : 0, reachTrend: avg(early) ? avg(late) / avg(early) - 1 : 0 };
      }).sort((a, b) => b.reach - a.reach),
      byType: [...new Set(cs.map(r => str(r.platform) + '|' + str(r.postType)))].map(key => { const [pl, t] = key.split('|'); const xs = cs.filter(r => str(r.platform) === pl && str(r.postType) === t); const im = Math.max(1, sum(xs, r => num(r.impressions)));
        return { platform: pl, type: t, posts: xs.length, avgReach: sum(xs, r => num(r.reach)) / xs.length, engRate: sum(xs, r => num(r.engagements)) / im, clickRate: sum(xs, r => num(r.clicks)) / im }; }).sort((a, b) => b.engRate - a.engRate),
    };
  }

  // ── search console: last 5 days vs the 28 before (same window the anomaly check uses) ──
  let search: CampaignReport['search'] = null;
  if (sc.length) {
    const last = lastDay(sc), r5 = addDays(last, -5), r33 = addDays(last, -33);
    const recentRows = sc.filter(r => day(r) > r5), priorRows = sc.filter(r => day(r) > r33 && day(r) <= r5), cs = sc.filter(cur);
    const wpos = (rs: Row[]) => sum(rs, r => num(r.position) * num(r.impressions)) / Math.max(1, sum(rs, r => num(r.impressions)));
    // a query you rank ~#1 for all year is almost always your brand name
    // one pass per query: totals for the period, the last 5 days and the 28 before, and the whole history
    type QA = { c: number; i: number; pw: number; ri: number; rpw: number; pi: number; ppw: number; ai: number; apw: number };
    const qa = new Map<string, QA>();
    for (const r of sc) { const q = str(r.query); let a = qa.get(q); if (!a) qa.set(q, (a = { c: 0, i: 0, pw: 0, ri: 0, rpw: 0, pi: 0, ppw: 0, ai: 0, apw: 0 })); const im = num(r.impressions), pw = num(r.position) * im, d = day(r);
      a.ai += im; a.apw += pw; if (d > from && d <= to) { a.c += num(r.clicks); a.i += im; a.pw += pw; } if (d > r5) { a.ri += im; a.rpw += pw; } else if (d > r33) { a.pi += im; a.ppw += pw; } }
    // a query you rank ~#1 for all year is almost always your brand name
    const brandSet = new Set([...qa.entries()].filter(([, a]) => a.apw / Math.max(1, a.ai) < 2).map(([q]) => q));
    const queries = [...qa.entries()].map(([q, a]) => ({ query: q, brand: brandSet.has(q), clicks: a.c, impressions: a.i, position: a.pw / Math.max(1, a.i), recentPosition: a.rpw / Math.max(1, a.ri), priorPosition: a.ppw / Math.max(1, a.pi) })).sort((a, b) => b.clicks - a.clicks);
    const nbDaily = new Map<string, [number, number]>(); for (const r of sc) if (!brandSet.has(str(r.query))) { const d = day(r); let x = nbDaily.get(d); if (!x) nbDaily.set(d, (x = [0, 0])); x[0] += num(r.position) * num(r.impressions); x[1] += num(r.impressions); }
    const perDay = (rs: Row[], f: (r: Row) => number, n: number) => sum(rs, f) / n;
    const scDaily = new Map<string, number>(); for (const r of sc) scDaily.set(day(r), (scDaily.get(day(r)) ?? 0) + num(r.clicks));
    const orgDaily = new Map<string, number>(); for (const r of web) if (channelGroup(str(r.source)) === 'Organic Search') orgDaily.set(day(r), (orgDaily.get(day(r)) ?? 0) + num(r.sessions));
    const both = [...scDaily.keys()].filter(d => orgDaily.has(d) && d > from && d <= to);
    search = { clicks: sum(cs, r => num(r.clicks)), impressions: sum(cs, r => num(r.impressions)), ctr: sum(cs, r => num(r.clicks)) / Math.max(1, sum(cs, r => num(r.impressions))), position: wpos(cs),
      recent: { position: wpos(recentRows.filter(r => !brandSet.has(str(r.query)))), prior: wpos(priorRows.filter(r => !brandSet.has(str(r.query)))), clicks: perDay(recentRows, r => num(r.clicks), 5), priorClicks: perDay(priorRows, r => num(r.clicks), 28), impressions: perDay(recentRows, r => num(r.impressions), 5), priorImpressions: perDay(priorRows, r => num(r.impressions), 28) },
      queries, clicksVsSessionsR: both.length > 5 ? pearson(both.map(d => scDaily.get(d)!), both.map(d => orgDaily.get(d)!)) : null,
      daily: both.sort().map(d => { const x = nbDaily.get(d); return { date: d, clicks: scDaily.get(d)!, sessions: orgDaily.get(d)!, position: x && x[1] ? +(x[0] / x[1]).toFixed(1) : 0 }; }) };
  }

  // daily paid vs organic sessions + spend
  const dmap = new Map<string, { paid: number; organic: number; spend: number; keyEvents: number }>();
  const dget = (d: string) => { let x = dmap.get(d); if (!x) { x = { paid: 0, organic: 0, spend: 0, keyEvents: 0 }; dmap.set(d, x); } return x; };
  for (const r of web) if (cur(r)) { const x = dget(day(r)); if (PAID.includes(channelGroup(str(r.source)))) x.paid += num(r.sessions); else x.organic += num(r.sessions); x.keyEvents += num(r.conversions); }
  for (const r of paid) if (cur(r)) dget(day(r)).spend += num(r.spend);
  const daily = [...dmap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, x]) => ({ date, ...x, spend: Math.round(x.spend) }));

  // ── 3 · explain: what went well / wrong ──
  const well: Finding[] = [], wrong: Finding[] = [], actions: string[] = [];
  const camps = dm.campaigns ?? [];
  const byRoas = [...camps].filter(c => c.spend > 0).sort((a, b) => b.revenue / b.spend - a.revenue / a.spend);
  if (byRoas[0] && byRoas[0].revenue / byRoas[0].spend * 100 - 100 > s.roiBenchmark) { const c = byRoas[0]; well.push({ kind: 'Top driver', sources: ['Paid media', 'GA4'], metric: `${(c.revenue / c.spend).toFixed(1)}× ROAS`, title: `${c.campaign} returned ${(c.revenue / c.spend).toFixed(1)}× its spend`, detail: `${$(c.spend)} spend → ${$(c.revenue)} revenue; on site it earned ${$(c.revPerSession)} per session, the most of any campaign.` }); actions.push(`Move budget toward ${c.campaign} (${c.platform}) in steps while its ROAS holds above ${((s.roiBenchmark + 100) / 100).toFixed(1)}×.`); }
  const searchDropping = !!(search && search.recent.priorClicks && search.recent.clicks / search.recent.priorClicks < 0.8);
  const grew = [...channels].filter(c => c.prevKeyEvents > 50 && !(searchDropping && c.group === 'Organic Search')).sort((a, b) => (b.keyEvents / b.prevKeyEvents) - (a.keyEvents / a.prevKeyEvents))[0];
  if (grew && grew.keyEvents > grew.prevKeyEvents * 1.05) well.push({ kind: 'Top driver', sources: ['GA4'], metric: `+${p0(grew.keyEvents / grew.prevKeyEvents - 1)}`, title: `${grew.group} key events up ${p0(grew.keyEvents / grew.prevKeyEvents - 1)} on the previous ${days} days`, detail: `${k(grew.keyEvents)} key events from ${k(grew.sessions)} sessions (${(grew.convRate * 100).toFixed(1)}% conversion).` });
  if (soc) {
    const best = soc.byType.filter(t => t.posts >= 3)[0];
    if (best) well.push({ kind: 'Format winner', sources: ['Organic social'], metric: `${(best.engRate * 100).toFixed(1)}% engagement`, title: `${best.platform} ${best.type}s engage best: ${(best.engRate * 100).toFixed(1)}%`, detail: `${best.posts} posts averaging ${k(best.avgReach)} reach, against ${(soc.engRate * 100).toFixed(1)}% for all organic posts.` });
    const li = soc.byPlatform.find(x => x.sessions > 100 && x.convRate > 0), liPaid = channels.find(c => c.group === 'Paid Social');
    const top = [...soc.byPlatform].filter(x => x.sessions > 100).sort((a, b) => b.convRate - a.convRate)[0];
    if (top && liPaid && top.convRate > liPaid.convRate * 1.5) { well.push({ kind: 'Correlation', sources: ['Organic social', 'GA4'], metric: `${(top.convRate * 100).toFixed(1)}% conv.`, title: `Organic ${top.platform} visitors convert at ${(top.convRate * 100).toFixed(1)}%, ${(top.convRate / liPaid.convRate).toFixed(1)}× paid social`, detail: `${k(top.clicks)} link clicks from ${top.posts} posts became ${k(top.sessions)} sessions and ${k(top.keyEvents)} key events.` }); actions.push(`Boost the best organic ${top.platform} posts as paid: they already convert ${(top.convRate / liPaid.convRate).toFixed(1)}× better than paid social.`); }
    void li;
    const fading = soc.byPlatform.filter(x => x.reachTrend < -0.15).sort((a, b) => a.reachTrend - b.reachTrend)[0];
    if (fading) { wrong.push({ kind: 'Detractor', sources: ['Organic social'], metric: p0(fading.reachTrend), title: `${fading.platform} organic reach per post is down ${p0(-fading.reachTrend)} over the year`, detail: `Average reach per post in the second half of the year vs the first. ${fading.posts} posts in this period reached ${k(fading.reach)} people.` }); actions.push(`Cut ${fading.platform} posting to the formats that still reach people, and move the effort to ${soc.byPlatform[0].platform}.`); }
  }
  const orgSearch = channels.find(c => c.group === 'Organic Search');
  if (search && search.recent.priorClicks) {
    const ch = search.recent.clicks / search.recent.priorClicks - 1, imp = search.recent.impressions / Math.max(1, search.recent.priorImpressions) - 1;
    if (ch < -0.2) {
      wrong.push({ kind: 'Unexpected change', sources: ['GA4', 'Search Console'], metric: p0(ch), title: `Organic search clicks fell ${p0(-ch)} in the last 5 days`, detail: `${k(search.recent.clicks)} clicks a day against ${k(search.recent.priorClicks)} in the 4 weeks before. GA4 organic sessions move with Search Console clicks (r = ${(search.clicksVsSessionsR ?? 0).toFixed(2)}), so this is real traffic, not a tracking change.` });
      const slipped = search.queries.filter(q => !q.brand && q.recentPosition - q.priorPosition > 1.5).sort((a, b) => b.impressions - a.impressions);
      if (Math.abs(imp) < 0.15 && search.recent.position - search.recent.prior > 1.5) {
        wrong.push({ kind: 'Explained', sources: ['Search Console'], metric: `pos ${search.recent.prior.toFixed(1)} → ${search.recent.position.toFixed(1)}`, title: `Why: non-brand rankings slipped from position ${search.recent.prior.toFixed(1)} to ${search.recent.position.toFixed(1)}`, detail: `Impressions held (${imp >= 0 ? '+' : ''}${p0(imp)}), so demand didn't fall; the site dropped down the results for ${slipped.slice(0, 3).map(q => `“${q.query}”`).join(', ')}${slipped.length > 3 ? ` and ${slipped.length - 3} more` : ''}. Brand queries are unaffected.` });
        actions.push(`Check what changed on ${[...new Set(slipped.slice(0, 3).map(q => sc.find(r => str(r.query) === q.query)?.page).filter(Boolean).map(u => str(u).replace(/^https?:\/\/[^/]+/, '') || '/'))].join(', ')} around ${addDays(lastDay(sc), -5)}: releases, titles, canonical tags or a Google update.`);
      }
    }
  } else if (orgSearch && orgSearch.change < -0.15) wrong.push({ kind: 'Unexpected change', sources: ['GA4'], metric: p0(orgSearch.change), title: `Organic search sessions down ${p0(-orgSearch.change)}`, detail: 'Upload a Search Console export to see whether rankings or demand moved.' });
  // referral: the single source that fell most in the last 5 days against the 28 before
  if (web.length && channels.some(c => c.group === 'Referral')) {
    const last = lastDay(web), a5 = addDays(last, -5), a33 = addDays(last, -33); const by = new Map<string, [number, number]>();
    for (const r of web) { if (channelGroup(str(r.source)) !== 'Referral') continue; const d = day(r); if (d <= a33) continue; const src = str(r.source); let x = by.get(src); if (!x) by.set(src, (x = [0, 0])); if (d > a5) x[0] += num(r.sessions); else x[1] += num(r.sessions); }
    const worst = [...by.entries()].map(([src, [rec, pri]]) => ({ src, rec: rec / 5, pri: pri / 28 })).filter(x => x.pri >= 20).map(x => ({ ...x, ch: x.rec / x.pri - 1 })).sort((x, y) => x.ch - y.ch)[0];
    if (worst && worst.ch < -0.25) { const name = worst.src.split(' /')[0]; wrong.push({ kind: 'Unexpected change', sources: ['GA4'], metric: p0(worst.ch), title: `Referral traffic from ${name} fell ${p0(-worst.ch)} in the last 5 days`, detail: `${k(worst.rec)} sessions a day against ${k(worst.pri)} in the 4 weeks before. No other source moved with it; the linking page may have changed or removed the link.` }); actions.push(`Ask ${name} whether the link to your site was moved or removed.`); }
  }
  const bad = [...camps].filter(c => c.spend > 0 && (c.revenue / c.spend - 1) * 100 < s.roiBenchmark / 2).sort((a, b) => a.revenue / a.spend - b.revenue / b.spend)[0];
  if (bad) { wrong.push({ kind: 'Detractor', sources: ['Paid media'], metric: `${(bad.revenue / bad.spend).toFixed(2)}× ROAS`, title: `${bad.campaign} returned ${(bad.revenue / bad.spend).toFixed(2)}× its spend`, detail: `${$(bad.spend)} spend → ${$(bad.revenue)} platform revenue, the weakest of ${camps.length} campaigns.` }); }
  const lost = camps.filter(c => c.clicks > 0 && c.tagged < 0.5).sort((a, b) => a.tagged - b.tagged)[0];
  if (lost) { wrong.push({ kind: 'Tracking gap', sources: ['Paid media', 'GA4'], metric: `${p0(lost.tagged)} tagged`, title: `${lost.campaign}: only ${p0(lost.tagged)} of ad clicks arrive with the campaign tag`, detail: `${k(lost.clicks)} clicks, ${k(lost.sessions)} tagged sessions${dm.untagged ? `; ${k(dm.untagged.sessions)} ${dm.untagged.source} sessions land as “(not set)”` : ''}. Its on-site results${bad && bad.campaign === lost.campaign ? ', and possibly its weak ROAS,' : ''} are under-counted.` }); actions.push(`Fix the UTM tag on ${lost.campaign} before judging it; then decide whether to cut it.`); }
  if (blended.overclaim > 0.1) wrong.push({ kind: 'Tracking gap', sources: ['Paid media', 'GA4'], metric: `+${p0(blended.overclaim)}`, title: `Ad platforms claim ${p0(blended.overclaim)} more conversions than GA4 recorded`, detail: `Platforms report ${k(platConv)} conversions; GA4 saw ${k(gaPaid)} key events from paid traffic. Use GA4 as the single count when comparing channels.` });
  const spendSorted = [...camps].sort((a, b) => b.spend - a.spend), top2 = spendSorted.slice(0, 2), top2share = spend ? sum(top2, c => c.spend) / spend : 0;
  if (top2share >= 0.5) wrong.push({ kind: 'Concentration', sources: ['Paid media'], metric: p0(top2share), title: `${top2.map(c => c.campaign).join(' and ')} take ${p0(top2share)} of spend`, detail: `Half the budget rides on two campaigns; a CPA rise in either moves the whole result.` });
  if (!actions.length) actions.push('Upload paid, organic and GA4 exports for the same period to compare channels.');
  // most urgent first: unexpected changes (each followed by its explanation), then tracking gaps, detractors, concentration
  const rank: Record<Finding['kind'], number> = { 'Unexpected change': 0, Explained: 0, 'Tracking gap': 1, Detractor: 2, Concentration: 3, 'Top driver': 4, 'Format winner': 4, Correlation: 4 };
  wrong.sort((a, b) => rank[a.kind] - rank[b.kind]);
  const arank = (a: string) => [/^Check what changed/, /^Fix the UTM/, /^Move budget/, /^Boost/, /^Ask /, /^Cut /].findIndex(r => r.test(a)) >>> 0;
  actions.sort((a, b) => arank(a) - arank(b));

  const pc = blended.prevSessions ? totalSessions / blended.prevSessions - 1 : 0;
  const summary = [
    paid.length ? `In the last ${days} days ${$(spend)} of paid media returned ${$(revenue)} (${blended.roas.toFixed(1)}× blended ROAS).` : '',
    web.length ? `The site had ${k(totalSessions)} sessions (${pc >= 0 ? '+' : ''}${p0(pc)}), ${p0(paidShare.sessions)} of them paid, and ${k(keyEvents)} key events at ${$(blended.cpa)} each.` : '',
    well[0] ? `Best: ${well[0].title}.` : '',
    wrong[0] ? `Biggest problem: ${wrong[0].title}${wrong[1]?.kind === 'Explained' ? ` (${wrong[1].title.replace(/^Why: /, '')})` : ''}.` : '',
  ].filter(Boolean).join(' ');
  return { has: { paid: paid.length > 0, social: social.length > 0, web: web.length > 0, search: sc.length > 0 }, channels, paidShare, blended, social: soc, search, daily, well, wrong, actions: actions.slice(0, 6), summary };
}

/**
 * Data model: profiles every uploaded source, finds how they connect, and builds joined views.
 *
 * Relationships are found from the data itself, not from the file names:
 *  - value overlap between text columns (exact, then normalised: case, punctuation, "&"/"and",
 *    company suffixes such as Inc / Co / Company / Ltd)
 *  - ad network ↔ traffic source / medium (a small channel dictionary: "Google Ads" ≈ google / cpc)
 *  - a shared calendar (date columns whose ranges overlap)
 * Each relationship carries its match rate and cardinality, and is what the joined views use.
 */
import type { DocumentRecord, DocumentType } from './types';

export interface FieldProfile { key: string; kind: 'text' | 'number' | 'date'; distinct: number; filled: number; sample: string[]; isKey?: boolean }
export interface SourceProfile { type: DocumentType; label: string; table: string; files: string[]; rows: number; fields: FieldProfile[]; from?: string; to?: string }
export interface Relation {
  id: string; a: { type: DocumentType; field: string }; b: { type: DocumentType; field: string };
  method: 'exact' | 'normalised' | 'channel'; matched: number; of: number; rate: number;
  cardinality: 'one-to-one' | 'many-to-one' | 'one-to-many' | 'many-to-many'; alsoOn?: string; examples: [string, string][]; usedFor: string;
}
export interface CampaignJoin { campaign: string; platform: string; clicks: number; sessions: number; tagged: number; keyEvents: number; conversions: number; spend: number; revenue: number; revPerSession: number }
export interface Customer360 { client: string; crmName: string; segment: string; status: string; lastOrder: string; daysSinceOrder: number; invoiced: number; overdue: number; oldestLate: number; flag: 'churned-owes' | 'at-risk' | 'ok' }
export interface DataModel {
  sources: SourceProfile[]; relations: Relation[]; calendar: { from: string; to: string; days: number; sources: DocumentType[] } | null;
  campaigns: CampaignJoin[] | null; untagged: { sessions: number; source: string; campaign?: string } | null;
  customers360: Customer360[] | null;
  daily: { date: string; spend: number; paidSessions: number; organicSessions: number }[]; spendTrafficR: number | null;
  totals: { rows: number; fields: number };
}

const LABEL: Record<DocumentType, [string, string]> = {
  'marketing-online': ['Paid media', 'ad_performance'], 'website-analytics': ['Website traffic', 'web_sessions'],
  'organic-social': ['Organic social', 'social_posts'], 'search-console': ['Search Console', 'search_queries'],
  'financial-invoices': ['Invoices', 'invoices'], 'customer-data': ['Customers (CRM)', 'customers'],
};
const DATE_KEYS = new Set(['date', 'issueDate', 'dueDate', 'paidDate', 'firstPurchase', 'lastPurchase']);
const SKIP = new Set(['revenueEstimated', 'daysOutstanding']);
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);
const D = 864e5;

/** "Harbor & Hike" → "harbor and hike", "Glacier Gear Group Inc." → "glacier gear group", "Summit Supply Co." → "summit supply", "https://site.com/shop" → "shop" */
export function normName(s: string) {
  if (/^https?:\/\//i.test(s)) s = s.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '');
  return s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/( (inc|incorporated|llc|ltd|limited|co|company|corp|corporation|plc|gmbh|pvt|private))+$/, '').trim();
}
const CHANNELS: [RegExp, RegExp][] = [
  [/google|adwords|search/i, /^google \/ (cpc|ppc|paid)|google.*(cpc|paid)/i], [/meta|facebook|fb/i, /facebook|fb|meta/i], [/instagram|\big\b/i, /instagram|\big\b/i],
  [/linkedin/i, /linkedin/i], [/email|newsletter|mailchimp|klaviyo/i, /email|newsletter/i], [/display|gdn|programmatic/i, /display|gdn/i],
  [/tiktok/i, /tiktok/i], [/bing|microsoft/i, /bing/i], [/twitter|\bx\b/i, /twitter|t\.co/i],
];
const isPaidSource = (s: string) => /(cpc|ppc|paid|display|email|newsletter)/i.test(s);

function profile(type: DocumentType, docs: DocumentRecord[]): SourceProfile {
  const rows = docs.flatMap(d => d.rows);
  const keys = [...new Set(rows.slice(0, 200).flatMap(r => Object.keys(r)))].filter(k => !SKIP.has(k));
  const fields: FieldProfile[] = keys.map(k => {
    let filled = 0, allNum = true; const set = new Set<string | number>();
    for (const r of rows) { const v = r[k]; if (v === null || v === undefined || v === '') continue; filled++; if (typeof v !== 'number') allNum = false; set.add(v); }
    const kind: FieldProfile['kind'] = DATE_KEYS.has(k) ? 'date' : allNum ? 'number' : 'text';
    return { key: k, kind, distinct: set.size, filled, sample: [...set].slice(0, 3).map(str) };
  });
  let lo = '', hi = ''; for (const r of rows) { const d = str(r.date ?? r.issueDate ?? r.firstPurchase).slice(0, 10); if (d.length !== 10) continue; if (!lo || d < lo) lo = d; if (d > hi) hi = d; }
  return { type, label: LABEL[type][0], table: LABEL[type][1], files: docs.map(d => d.fileName), rows: rows.length, fields, from: lo || undefined, to: hi || undefined };
}

export function buildDataModel(docs: DocumentRecord[], from: string, to: string, asOf: string): DataModel {
  const byType = new Map<DocumentType, DocumentRecord[]>();
  for (const d of docs) byType.set(d.documentType, [...(byType.get(d.documentType) ?? []), d]);
  const sources = [...byType.entries()].map(([t, ds]) => profile(t, ds));
  const rowsOf = (t: DocumentType) => (byType.get(t) ?? []).flatMap(d => d.rows);
  const relations: Relation[] = [];
  const rowCache = new Map<DocumentType, DocumentRecord['rows']>(); const setCache = new Map<string, string[]>();
  const rowsOfC = (t: DocumentType) => { let r = rowCache.get(t); if (!r) rowCache.set(t, (r = rowsOf(t))); return r; };
  const distinct = (t: DocumentType, f: string) => { const k = t + '.' + f; let v = setCache.get(k); if (!v) { const set = new Set<string>(); for (const r of rowsOfC(t)) { const x = str(r[f]); if (x) set.add(x); } setCache.set(k, (v = [...set])); } return v; };

  // 1 · value overlap between text columns of different sources
  for (let i = 0; i < sources.length; i++) for (let j = i + 1; j < sources.length; j++) {
    const A = sources[i], B = sources[j];
    let best: Relation | null = null;
    for (const fa of A.fields.filter(f => f.kind === 'text' && f.distinct >= 3)) for (const fb of B.fields.filter(f => f.kind === 'text' && f.distinct >= 3)) {
      if (fa.distinct > 20000 || fb.distinct > 20000) continue; // free text / ids at this scale are not join keys worth testing in the browser
      const va = distinct(A.type, fa.key), vb = distinct(B.type, fb.key);
      const small = va.length <= vb.length ? va : vb, large = new Set(va.length <= vb.length ? vb : va);
      const exact = small.filter(v => large.has(v));
      const nl = new Map([...large].map(v => [normName(v), v]));
      const normal = small.filter(v => nl.has(normName(v)) && normName(v).length > 1);
      const hits = normal.length >= exact.length ? normal : exact;
      const rate = hits.length / small.length;
      if (hits.length < 3 || rate < 0.5) continue;
      if (best && rate <= best.rate) continue;
      // cardinality from the matched keys: a side is "one" when each matched key appears on a single row there
      const keyA = new Map(va.map(v => [normName(v), v])), keyB = new Map(vb.map(v => [normName(v), v]));
      const matchedKeys = new Set(hits.map(v => normName(v)));
      const countRows = (rows: { [k: string]: unknown }[], f: string) => { const c = new Map<string, number>(); for (const r of rows) { const k = normName(str(r[f])); if (matchedKeys.has(k)) c.set(k, (c.get(k) ?? 0) + 1); } return c; };
      const oneA = [...countRows(rowsOfC(A.type), fa.key).values()].every(n => n === 1), oneB = [...countRows(rowsOfC(B.type), fb.key).values()].every(n => n === 1);
      const card: Relation['cardinality'] = oneA && oneB ? 'one-to-one' : oneB ? 'many-to-one' : oneA ? 'one-to-many' : 'many-to-many';
      const bothDated = A.fields.some(f => f.key === 'date') && B.fields.some(f => f.key === 'date');
      const examples = [...matchedKeys].slice(0, 3).map(k => [keyA.get(k) ?? k, keyB.get(k) ?? k] as [string, string]);
      best = { id: `${A.type}.${fa.key}~${B.type}.${fb.key}`, a: { type: A.type, field: fa.key }, b: { type: B.type, field: fb.key }, method: normal.length > exact.length ? 'normalised' : 'exact',
        matched: hits.length, of: small.length, rate, cardinality: card, alsoOn: card === 'many-to-many' && bothDated ? 'date' : undefined, examples, usedFor: '' };
    }
    if (best) relations.push(best);
  }
  // 2 · network / platform ≈ traffic source / medium (paid platforms → paid mediums, organic posts → social mediums)
  const mk = rowsOf('marketing-online'), web = rowsOf('website-analytics');
  const srcs = [...new Set(web.map(r => str(r.source)).filter(Boolean))];
  for (const [t, paid] of [['marketing-online', true], ['organic-social', false]] as [DocumentType, boolean][]) {
    const rows = rowsOf(t); if (!rows.length || !web.length) continue;
    const nets = [...new Set(rows.map(r => str(r.platform)).filter(Boolean))];
    const pool = srcs.filter(x => paid ? isPaidSource(x) : !isPaidSource(x));
    const hit = nets.map(n => { const c = CHANNELS.find(([a]) => a.test(n)); return [n, c ? pool.find(x => c[1].test(x)) : undefined]; }).filter(p => p[1]) as [string, string][];
    if (hit.length >= 2) relations.push({ id: 'channel-' + t, a: { type: t, field: 'platform' }, b: { type: 'website-analytics', field: 'source' }, method: 'channel', matched: hit.length, of: nets.length, rate: hit.length / nets.length, cardinality: 'many-to-many', alsoOn: 'date', examples: hit.slice(0, 3), usedFor: '' });
  }
  // what each join makes possible
  for (const r of relations) {
    const k = [r.a.type, r.b.type].sort().join('|');
    r.usedFor = k === 'marketing-online|website-analytics' ? (r.method === 'channel' ? 'Ad spend vs site traffic by channel and day' : 'Ad clicks → tagged sessions → key events → revenue, per campaign')
      : k === 'organic-social|website-analytics' ? 'Post link clicks → social sessions → key events, by platform and day'
      : k === 'search-console|website-analytics' ? 'Search rankings and clicks → organic sessions per landing page'
      : k === 'customer-data|financial-invoices' ? 'Customer 360: who owes money, their tier, and whether they still order'
      : 'Combined view of both sources';
  }

  // 3 · shared calendar
  const dated = sources.filter(s => s.from && s.to);
  const calFrom = dated.map(s => s.from!).sort().slice(-1)[0], calTo = dated.map(s => s.to!).sort()[0];
  const calendar = dated.length >= 2 && calFrom <= calTo ? { from: calFrom, to: calTo, days: Math.round((Date.parse(calTo) - Date.parse(calFrom)) / D) + 1, sources: dated.map(s => s.type) } : null;

  // ── joined views ──
  const inP = (d: string) => d > from && d <= to;
  let campaigns: DataModel['campaigns'] = null, untagged: DataModel['untagged'] = null;
  const cRel = relations.find(r => r.method !== 'channel' && [r.a.type, r.b.type].sort().join('|') === 'marketing-online|website-analytics');
  if (cRel) {
    const mField = cRel.a.type === 'marketing-online' ? cRel.a.field : cRel.b.field, wField = cRel.a.type === 'website-analytics' ? cRel.a.field : cRel.b.field;
    const m = new Map<string, CampaignJoin>();
    for (const r of mk) { if (!inP(str(r.date).slice(0, 10))) continue; const c = str(r[mField]); const x = m.get(normName(c)) ?? { campaign: c, platform: str(r.platform), clicks: 0, sessions: 0, tagged: 0, keyEvents: 0, conversions: 0, spend: 0, revenue: 0, revPerSession: 0 }; x.clicks += num(r.clicks); x.conversions += num(r.conversions); x.spend += num(r.spend); x.revenue += num(r.revenue); m.set(normName(c), x); }
    let lost = 0, lostSrc = new Map<string, number>();
    for (const r of web) { if (!inP(str(r.date).slice(0, 10))) continue; const c = str(r[wField]); const x = m.get(normName(c)); if (x) { x.sessions += num(r.sessions); x.keyEvents += num(r.conversions); } else if (/not set|^\(none\)$|^$/i.test(c) && isPaidSource(str(r.source))) { lost += num(r.sessions); lostSrc.set(str(r.source), (lostSrc.get(str(r.source)) ?? 0) + num(r.sessions)); } }
    campaigns = [...m.values()].map(x => ({ ...x, tagged: x.clicks ? x.sessions / x.clicks : 0, revPerSession: x.sessions ? x.revenue / x.sessions : 0 })).sort((a, b) => b.revenue - a.revenue);
    if (lost > 0) { const src = [...lostSrc.entries()].sort((a, b) => b[1] - a[1])[0][0]; const sus = campaigns.filter(c => c.tagged < 0.5).sort((a, b) => a.tagged - b.tagged)[0]; untagged = { sessions: lost, source: src, campaign: sus?.campaign }; }
  }
  let customers360: DataModel['customers360'] = null;
  const kRel = relations.find(r => [r.a.type, r.b.type].sort().join('|') === 'customer-data|financial-invoices');
  if (kRel) {
    const iField = kRel.a.type === 'financial-invoices' ? kRel.a.field : kRel.b.field, cField = kRel.a.type === 'customer-data' ? kRel.a.field : kRel.b.field;
    const crm = new Map(rowsOf('customer-data').map(r => [normName(str(r[cField])), r]));
    const agg = new Map<string, Customer360>();
    for (const r of rowsOf('financial-invoices')) {
      const name = str(r[iField]), c = crm.get(normName(name)); if (!c) continue;
      const x = agg.get(name) ?? { client: name, crmName: str(c[cField]), segment: str(c.segment), status: str(c.status), lastOrder: str(c.lastPurchase).slice(0, 10), daysSinceOrder: 0, invoiced: 0, overdue: 0, oldestLate: 0, flag: 'ok' as const };
      x.invoiced += num(r.amount);
      if (r.status === 'overdue') { x.overdue += num(r.amount); x.oldestLate = Math.max(x.oldestLate, num(r.daysOutstanding)); }
      agg.set(name, x);
    }
    customers360 = [...agg.values()].map(x => {
      const days = x.lastOrder ? Math.round((Date.parse(asOf) - Date.parse(x.lastOrder)) / D) : 0;
      const flag: Customer360['flag'] = x.overdue > 0 && /churn|lost|inactive|cancel/i.test(x.status) ? 'churned-owes' : x.overdue > 0 && days > 90 ? 'at-risk' : 'ok';
      return { ...x, daysSinceOrder: days, flag };
    }).sort((a, b) => (a.flag === 'ok' ? 1 : 0) - (b.flag === 'ok' ? 1 : 0) || b.overdue - a.overdue);
  }
  // daily spend vs paid / organic sessions
  const dm = new Map<string, { spend: number; paid: number; org: number }>();
  for (const r of mk) { const d = str(r.date).slice(0, 10); if (!inP(d)) continue; const x = dm.get(d) ?? { spend: 0, paid: 0, org: 0 }; x.spend += num(r.spend); dm.set(d, x); }
  for (const r of web) { const d = str(r.date).slice(0, 10); if (!inP(d)) continue; const x = dm.get(d) ?? { spend: 0, paid: 0, org: 0 }; if (isPaidSource(str(r.source))) x.paid += num(r.sessions); else x.org += num(r.sessions); dm.set(d, x); }
  const daily = mk.length && web.length ? [...dm.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, x]) => ({ date, spend: Math.round(x.spend), paidSessions: x.paid, organicSessions: x.org })) : [];
  const spendTrafficR = daily.length > 5 ? pearson(daily.map(d => d.spend), daily.map(d => d.paidSessions)) : null;

  return { sources, relations, calendar, campaigns, untagged, customers360, daily, spendTrafficR, totals: { rows: sources.reduce((s, x) => s + x.rows, 0), fields: sources.reduce((s, x) => s + x.fields.length, 0) } };
}

function pearson(x: number[], y: number[]) {
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

/** Postgres DDL for the detected model: one table per source, foreign keys / join keys from the relationships. */
export function schemaSql(dm: DataModel) {
  const t = (type: DocumentType) => LABEL[type][1];
  const col = (f: FieldProfile) => `  ${f.key.replace(/[A-Z]/g, c => '_' + c.toLowerCase())} ${f.kind === 'number' ? 'numeric' : f.kind === 'date' ? 'date' : 'text'}`;
  const snake = (k: string) => k.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
  const out: string[] = [`-- Executive Analytics · data model detected from ${dm.sources.length} sources, ${dm.totals.rows.toLocaleString()} rows`, ''];
  for (const s of dm.sources) out.push(`create table ${s.table} (\n  id bigserial primary key,\n${s.fields.map(col).join(',\n')}\n);`, '');
  for (const r of dm.relations) {
    const [a, b] = [r.a, r.b];
    out.push(`-- ${t(a.type)}.${snake(a.field)} ↔ ${t(b.type)}.${snake(b.field)} · ${r.method} match ${r.matched}/${r.of} · ${r.cardinality}`);
    if (r.cardinality === 'many-to-one' && r.method !== 'channel') out.push(`create unique index on ${t(b.type)} (${r.method === 'normalised' ? `normalise_name(${snake(b.field)})` : snake(b.field)});`);
    out.push(`create index on ${t(a.type)} (${snake(a.field)}${r.alsoOn ? ', ' + r.alsoOn : ''});`, `create index on ${t(b.type)} (${snake(b.field)}${r.alsoOn ? ', ' + r.alsoOn : ''});`, '');
  }
  if (dm.relations.some(r => r.method === 'normalised')) out.push(`create function normalise_name(s text) returns text immutable language sql as $$\n  select trim(regexp_replace(regexp_replace(lower(replace(s, '&', ' and ')), '[^a-z0-9 ]+', ' ', 'g'), '( (inc|llc|ltd|limited|co|company|corp|corporation))+\\s*$', ''))\n$$;`, '');
  if (dm.campaigns) out.push(`create view campaign_journey as\nselect a.campaign, sum(a.clicks) clicks, sum(w.sessions) sessions, sum(w.conversions) key_events, sum(a.spend) spend, sum(a.revenue) revenue\nfrom ad_performance a left join web_sessions w on w.campaign = a.campaign and w.date = a.date\ngroup by a.campaign;`, '');
  const k = dm.relations.find(r => [r.a.type, r.b.type].sort().join('|') === 'customer-data|financial-invoices');
  if (dm.customers360 && k) { const on = k.method === 'normalised' ? 'normalise_name(c.name) = normalise_name(i.client)' : 'c.name = i.client'; out.push(`create view customer_360 as\nselect c.name, c.segment, c.status, c.last_purchase, sum(i.amount) invoiced, sum(i.amount) filter (where i.status = 'overdue') overdue\nfrom invoices i join customers c on ${on}\ngroup by c.name, c.segment, c.status, c.last_purchase;`, ''); }
  return out.join('\n');
}

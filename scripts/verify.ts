/**
 * Verification suite: `npm run verify`
 *  A. Every headline figure is recomputed here from the raw tables with plain loops that share
 *     no code with the parser or the model, and must match to the cent.
 *  B. The parser is given awkward real-world files (European numbers, day-first dates, title rows,
 *     totals rows, currency text, look-alike headers) and must read exactly the expected values.
 *  C. Large files: a 1,000,000-row export must parse, roll up and total exactly.
 *  D. Commands, voice choice, the AI number guard and an AI provider round-trip (local mock).
 * The whole suite is run under several time zones by `npm run verify:tz`; results must be identical.
 */
import http from 'node:http';
import * as XLSX from 'xlsx';
import { northwind, toCsv, type Cell, type Table } from '../src/lib/northwind';
import { parseBuffer, mapColumns, detectType, toNumber, detectEuro, detectDateOrder, parseDateText } from '../src/lib/parser';
import { parseCsv } from '../src/lib/csv';
import { buildModel, digest } from '../src/lib/analytics';
import { aggregate, buildFacts } from '../src/lib/explore';
import { channelGroup } from '../src/lib/campaign';
import { dataChecks } from '../src/lib/checks';
import { interpret, matchInsight, periodAnswer } from '../src/lib/converse';
import { voiceScore, speechText, brief } from '../src/lib/voice';
import { complete, setLlm, unverifiedNumbers, listModels } from '../src/lib/llm';
import { ask } from '../src/lib/assistant';
import { playbook } from '../src/lib/actions';
import { DEFAULT_SETTINGS, type DocumentRecord, type DocumentType } from '../src/lib/types';

let pass = 0, fail = 0; const fails: string[] = [];
const ok = (name: string, cond: boolean, info = '') => { if (cond) pass++; else { fail++; fails.push(`${name} ${info}`); console.log('  ✗', name, info); } };
const eq = (name: string, a: number, b: number, tol = 0.005) => ok(name, Math.abs(a - b) <= tol, `got ${a}, expected ${b}`);
const same = (name: string, a: unknown, b: unknown) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const section = (s: string) => console.log('\n' + s);

/* ───────── A · independent recomputation ───────── */
section('A · figures recomputed independently from the raw tables');
const NOW = new Date('2026-11-12T12:00:00'); const TODAY = '2026-11-12';
const tables = northwind(new Date('2026-11-12'));
const T = (prefix: string) => tables.find(t => t.file.startsWith(prefix))!;
const day = (c: Cell) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? '').slice(0, 10));
const val = (c: Cell) => (typeof c === 'number' ? c : c === null ? 0 : Number(String(c).replace(/[$,%]/g, '')) || 0);
const col = (t: Table, h: string) => { const i = t.headers.indexOf(h); if (i < 0) throw new Error(`no column ${h} in ${t.file}`); return i; };
const shift = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

const TYPES: [DocumentType, string][] = [['marketing-online', 'marketing-online'], ['organic-social', 'marketing-organic'], ['website-analytics', 'website'], ['search-console', 'website-search'], ['financial-invoices', 'financial-invoices'], ['customer-data', 'customers'], ['website-analytics', 'website'], ['marketing-online', 'marketing-online']];
const docs: DocumentRecord[] = tables.map((t, i) => { const p = parseBuffer(enc(toCsv(t)), t.file + '.csv', 'auto'); ok(`type detected: ${t.file}`, p.type === TYPES[i][0], p.type); return { id: t.file, ownerId: 'u', fileName: t.file + '.csv', fileSize: 1, documentType: p.type, folderId: TYPES[i][1], uploadedAt: '', uploadedBy: 'x', status: 'processed' as const, meta: p.meta, rows: p.rows, includeInDashboard: true, includeInAssistant: true, sample: true }; });

for (const range of [7, 30, 90, 365] as const) {
  const s = { ...DEFAULT_SETTINGS, range }; const m = buildModel(docs, s, NOW);
  const from = shift(TODAY, -range), prevFrom = shift(TODAY, -2 * range); const inWin = (d: string) => d > from && d <= TODAY, inPrev = (d: string) => d > prevFrom && d <= from;
  // paid media
  const pm = T('01'); const c = { d: col(pm, 'Day'), net: col(pm, 'Network'), camp: col(pm, 'Campaign name'), imp: col(pm, 'Impr.'), clk: col(pm, 'Link clicks'), sp: col(pm, 'Amount spent (USD)'), res: col(pm, 'Results'), rev: col(pm, 'Purchase value (USD)') };
  let sp = 0, rev = 0, clk = 0, imp = 0, cv = 0, psp = 0, prev = 0; const byNet = new Map<string, [number, number, number]>();
  for (const r of pm.rows) { const d = day(r[c.d]); if (inWin(d)) { sp += val(r[c.sp]); rev += val(r[c.rev]); clk += val(r[c.clk]); imp += val(r[c.imp]); cv += val(r[c.res]); const x = byNet.get(String(r[c.net])) ?? [0, 0, 0]; x[0] += val(r[c.sp]); x[1] += val(r[c.rev]); x[2] += val(r[c.res]); byNet.set(String(r[c.net]), x); } else if (inPrev(d)) { psp += val(r[c.sp]); prev += val(r[c.rev]); } }
  eq(`${range}d spend`, m.marketing!.t.spend, sp); eq(`${range}d ad revenue`, m.marketing!.t.revenue, rev); eq(`${range}d clicks`, m.marketing!.t.clicks, clk); eq(`${range}d impressions`, m.marketing!.t.impressions, imp); eq(`${range}d conversions`, m.marketing!.t.conversions, cv);
  eq(`${range}d ROI %`, m.marketing!.roi, (rev - sp) / sp * 100, 1e-9);
  const hasPrev = range < 365; // 12 months of history: no full previous year
  ok(`${range}d previous-period flag`, m.compare.marketing === hasPrev); eq(`${range}d previous spend`, m.marketing!.p.spend, hasPrev ? psp : 0); eq(`${range}d previous revenue`, m.marketing!.p.revenue, hasPrev ? prev : 0);
  for (const p of m.marketing!.platforms) { const x = byNet.get(p.name)!; eq(`${range}d ${p.name} spend`, p.spend, x[0]); eq(`${range}d ${p.name} ROI`, p.roi, (x[1] - x[0]) / x[0] * 100, 1e-9); eq(`${range}d ${p.name} CPA`, p.cpa, x[2] ? x[0] / x[2] : 0, 1e-9); }
  // website
  const w = T('03'); const wc = { d: col(w, 'Date'), src: col(w, 'Session source / medium'), s: col(w, 'Sessions'), k: col(w, 'Key events'), b: col(w, 'Bounce rate'), u: col(w, 'Active users') };
  let ses = 0, ke = 0, bw = 0; const byGroup = new Map<string, number>();
  for (const r of w.rows) { const d = day(r[wc.d]); if (!inWin(d)) continue; ses += val(r[wc.s]); ke += val(r[wc.k]); bw += val(r[wc.s]) * val(r[wc.b]); const g = channelGroup(String(r[wc.src])); byGroup.set(g, (byGroup.get(g) ?? 0) + val(r[wc.s])); }
  eq(`${range}d sessions`, m.web!.t.sessions, ses); eq(`${range}d key events`, m.web!.t.conversions, ke); eq(`${range}d bounce rate (session-weighted)`, m.web!.t.bounce, bw / ses, 1e-9);
  eq(`${range}d channel sessions add up to the site total`, m.campaign!.channels.reduce((a, x) => a + x.sessions, 0), ses);
  for (const ch of m.campaign!.channels) eq(`${range}d ${ch.group} sessions`, ch.sessions, byGroup.get(ch.group) ?? 0);
  eq(`${range}d blended ROAS`, m.campaign!.blended.roas, rev / sp, 1e-9);
  // Explore, same window, must agree with the model and with the raw tables
  const F = buildFacts(docs); const a = aggregate(F, { grain: 'day', from: shift(from, 1), to: TODAY, groups: [], campaign: null, metric: 'sessions', breakdown: 'group' });
  eq(`${range}d Explore sessions`, a.totals.sessions, ses); eq(`${range}d Explore spend`, a.totals.spend, sp); eq(`${range}d Explore revenue`, a.totals.revenue, rev); eq(`${range}d Explore key events`, a.totals.keyEvents, ke);
  eq(`${range}d Explore buckets add up`, a.buckets.reduce((x, b) => x + (b.total as number), 0), ses, 0.01);
  if (range === 90) {
    // invoices, aged as of "today"
    const inv = T('05'); const ic = { amt: col(inv, 'Amount'), due: col(inv, 'Due Date'), paid: col(inv, 'Payment Date'), st: col(inv, 'Status'), iss: col(inv, 'Invoice Date') };
    let out = 0, od = 0, nod = 0, invWin = 0, oldest = 0;
    for (const r of inv.rows) { const isPaid = /^paid$/i.test(String(r[ic.st])); if (inWin(day(r[ic.iss]))) invWin += val(r[ic.amt]); if (isPaid) continue; out += val(r[ic.amt]); if (day(r[ic.due]) < TODAY) { od += val(r[ic.amt]); nod++; oldest = Math.max(oldest, Math.round((Date.parse(TODAY) - Date.parse(day(r[ic.due]))) / 864e5)); } }
    eq('outstanding invoices', m.finance!.outstanding, out); eq('overdue invoices', m.finance!.overdue, od); eq('overdue count', m.finance!.overdueList.length, nod); eq('invoiced in period', m.finance!.invoiced, invWin); eq('oldest days late', Number(m.finance!.overdueList[0]?.daysOutstanding ?? 0), oldest);
    eq('aging buckets add up to outstanding', m.finance!.aging.reduce((x, b) => x + b.amount, 0), out);
    const later = buildModel(docs, s, new Date('2026-12-20T12:00:00')); ok('overdue grows as time passes (not frozen at upload)', later.finance!.overdue > m.finance!.overdue && Number(later.finance!.overdueList[0].daysOutstanding) === oldest + 38);
    // customers
    const cu = T('06'); let ltv = 0; for (const r of cu.rows) ltv += val(r[col(cu, 'Lifetime value')]);
    eq('customers', m.customers!.total, cu.rows.length); eq('average lifetime value', m.customers!.ltv, ltv / cu.rows.length, 1e-6);
    eq('segments add up to all customers', m.customers!.segments.reduce((x, g) => x + g.count, 0), cu.rows.length);
    // monthly revenue = invoices issued in the month; forecast = OLS on complete months
    const byMonth = new Map<string, number>(); for (const r of inv.rows) { const k = day(r[ic.iss]).slice(0, 7); byMonth.set(k, (byMonth.get(k) ?? 0) + val(r[ic.amt])); }
    for (const x of m.revenueMonthly.filter(x => !isNaN(x.revenue))) eq(`revenue ${x.key}`, x.revenue, Math.round(byMonth.get(x.key) ?? 0));
    const ys = m.revenueMonthly.filter(x => !isNaN(x.revenue) && x.revenue > 0 && x.key < TODAY.slice(0, 7)).map(x => x.revenue); const n = ys.length, mx = (n - 1) / 2, my = ys.reduce((p, q) => p + q, 0) / n; let sxy = 0, sxx = 0; ys.forEach((y, i) => { sxy += (i - mx) * (y - my); sxx += (i - mx) ** 2; }); const slope = sxy / sxx, icpt = my - slope * mx;
    eq('forecast slope', m.forecast!.slope, slope, 1e-6); eq('forecast for next calendar month', m.forecast!.next, Math.round(icpt + slope * (n + 1)), 1);
    // search console: impression-weighted position
    const sc = T('04'); let pw = 0, im = 0, cl = 0; for (const r of sc.rows) { if (!inWin(day(r[col(sc, 'Date')]))) continue; pw += val(r[col(sc, 'Position')]) * val(r[col(sc, 'Impressions')]); im += val(r[col(sc, 'Impressions')]); cl += val(r[col(sc, 'Clicks')]); }
    eq('search clicks', m.campaign!.search!.clicks, cl); eq('search position (impression-weighted)', m.campaign!.search!.position, pw / im, 1e-9); eq('search CTR', m.campaign!.search!.ctr, cl / im, 1e-12);
    // data checks and insight hygiene
    const checks = dataChecks(docs, m); ok('data checks: none fail', checks.every(x => x.level !== 'fail'), checks.filter(x => x.level === 'fail').map(x => x.label).join()); ok('data checks: totals reconcile', checks.some(x => x.label === 'Totals reconcile to the files'));
    ok('insights carry no NaN / Infinity / undefined', m.insights.every(i => !/NaN|Infinity|undefined/.test(i.title + i.body + i.action + (i.calc ?? ''))));
    ok('insights ordered by severity', m.insights.map(i => ({ critical: 0, warning: 1, info: 2, success: 3 })[i.severity]).every((v, i, a) => i === 0 || a[i - 1] <= v));
    const twice = buildModel([...docs, { ...docs[0], id: 'dup', fileName: 'copy.csv' }], s, NOW); ok('a file uploaded twice is caught by the data checks', dataChecks([...docs, { ...docs[0], id: 'dup', fileName: 'copy.csv' }], twice).some(x => x.level === 'fail' && x.label === 'Same data in two files'));
    for (const i of m.insights) { const pb = playbook(i, m, s, 'Sandeep'); ok(`message for “${i.id}” is precise`, pb.email.body.split(/\s+/).length <= 130 && /Needed: /.test(pb.email.body) && /By: /.test(pb.email.body) && !/undefined|NaN/.test(pb.email.body), `${pb.email.body.split(/\s+/).length} words`); }
  }
}

/* ───────── B · awkward files ───────── */
section('B · parser on awkward real-world files');
const P = (text: string, name = 'x.csv', forced: DocumentType | 'auto' = 'auto') => parseBuffer(enc(text), name, forced);
{ // European export: semicolons, comma decimals, dot thousands, day-first dates, title + total rows
  const p = P('Rapport Google Ads;;;;;\nExporté le 12.11.2026;;;;;\nDate;Campaign;Impressions;Clicks;Cost;Conversions;Revenue\n' + '13.11.2026;Herbst;1.234;56;1.234,56;3;2.500,00\n14.11.2026;Herbst;2.000;80;987,40;5;4.100,50\nTotal;;3.234;136;2.221,96;8;6.600,50\n');
  same('EU file: rows kept (total row dropped)', p.rows.length, 2); same('EU file: dates', p.rows.map(r => r.date), ['2026-11-13', '2026-11-14']); eq('EU file: spend', p.meta.totals!.spend, 2221.96); eq('EU file: impressions "1.234" = 1234', Number(p.rows[0].impressions), 1234); eq('EU file: revenue', p.meta.totals!.revenue, 6600.5); same('EU file: number format', p.meta.quality!.numberFormat, '1.234,56');
}
{ const p = P('Date,Campaign,Platform,Impressions,Clicks,Cost,Conversions,Conv. value\n03/04/2026,A,Google,"12,000",480,"$1,234.50",24,"$3,600.00"\n04/04/2026,A,Google,"11,000",400,"$1,000.00",(2),"$3,000.00"\n05/04/2026,A,Google,"1.2K",410,"$1.1K",20,-\n');
  same('day-first inferred from row order', p.rows.map(r => r.date), ['2026-04-03', '2026-04-04', '2026-04-05']); eq('currency text', p.meta.totals!.spend, 3334.5); eq('(2) is negative', Number(p.rows[1].conversions), -2); eq('1.2K = 1200', Number(p.rows[2].impressions), 1200); same('"-" is empty, not zero-filled text', p.rows[2].revenue, null); ok('"Conv. value" read as revenue, not conversions', p.meta.mapped.includes('revenue') && Number(p.rows[0].revenue) === 3600); }
{ const p = P('Date,Campaign,Platform,Clicks,Cost,Conversions\n11/13/2026,A,Meta,10,5,1\n11/14/2026,A,Meta,10,5,1\n'); same('month-first when a day exceeds 12', p.rows.map(r => r.date), ['2026-11-13', '2026-11-14']); ok('no revenue column → estimated and flagged', p.rows[0].revenueEstimated === 1 && Number(p.rows[0].revenue) === 150 && p.warnings.some(w => /estimated/.test(w))); }
{ const p = P('Date,Campaign,Platform,Clicks,Cost,Conversions\n03/04/2026,A,Meta,10,5,1\n'); ok('truly ambiguous date is flagged', p.meta.quality!.dateFormat.includes('assumed') && p.warnings.some(w => /day-first or month-first/.test(w))); }
{ const p = P('Invoice,Customer,Amount Due,Invoice Date,Due Date,Paid Date,Status\nA-1,"Smith, Jones & Co.","1,000.00","Nov 1, 2026","1 Dec 2026",,Sent\nA-2,"Line\nbreak Ltd",500,2026-10-01,2026-10-31,2026-11-02,Paid\nA-3,X,250,20260901,20260915,,Overdue\n');
  same('invoice dates in three formats', p.rows.map(r => r.issueDate), ['2026-11-01', '2026-10-01', '2026-09-01']); same('quoted comma and line break in a name', [p.rows[0].client, p.rows[1].client], ['Smith, Jones & Co.', 'Line\nbreak Ltd']); same('status from the file', p.rows.map(r => r.status), ['pending', 'paid', 'overdue']); same('"Paid Date" is not mistaken for an ID', p.rows[0].invoiceNumber, 'A-1'); same('due date', p.rows[0].dueDate, '2026-12-01'); }
{ const m1 = mapColumns(['Day', 'Campaign', 'Cost / conv.', 'Cost', 'Conv. rate', 'Conversions', 'Avg. CPC'], 'marketing-online'); same('look-alike headers: Cost vs Cost / conv. vs Conv. rate', [m1.spend, m1.cpa, m1.conversions], [3, 2, 5]);
  const m2 = mapColumns(['Customer', 'Amount', 'Due Date', 'Paid Date'], 'financial-invoices'); ok('no invoice-number column → none invented', m2.invoiceNumber === undefined && m2.dueDate === 2 && m2.paidDate === 3 && m2.issueDate === undefined);
  same('GA4 export detected', detectType(['Date', 'Session source / medium', 'Sessions', 'Engaged sessions', 'Key events']), 'website-analytics'); same('Search Console detected', detectType(['Top queries', 'Clicks', 'Impressions', 'CTR', 'Position']), 'search-console'); }
{ const p = P('Date,Query,Page,Clicks,Impressions,CTR,Position\n2026-11-01,boots,/a,10,100,0.1,3.2\n2026-11-02,boots,/a,30,200,0.15,2.8\n'); same('CTR written as a fraction becomes a percentage for the whole column', p.rows.map(r => r.ctr), [10, 15]); }
{ const p = P('﻿Date\tSource\tSessions\tBounce rate\tAverage session duration\tKey events\n2026-11-01\tgoogle / organic\t100\t40%\t00:02:05\t4\n2026-11-01\tgoogle / organic\t\t\t\t\n\n2026-11-02 14:00\tgoogle / cpc\tabc\t0,5\t65\t1\n', 'ga.tsv');
  same('tab-separated with BOM', p.type, 'website-analytics'); eq('duration 00:02:05 = 125 s', Number(p.rows[0].avgDuration), 125); same('hour taken from a date-time', p.rows[2].hour, 14); ok('unreadable cell counted, not guessed', p.meta.quality!.invalid.sessions === 1 && p.rows[2].sessions === null); }
{ // Excel stores dates as serial day numbers; a time of day is the fraction
  const serial = (y: number, mo: number, d: number) => (Date.UTC(y, mo - 1, d) - Date.UTC(1899, 11, 30)) / 864e5;
  const ws = XLSX.utils.aoa_to_sheet([['Northwind export'], [], ['Date', 'Campaign', 'Platform', 'Clicks', 'Spend', 'Conversions', 'Revenue'], [serial(2026, 11, 12) + 0.6, 'A', 'Meta', 10, 99.5, 2, 300], [serial(2026, 1, 1), 'A', 'Meta', 5, 0.5, 1, 100]]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Data'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['x']]), 'Notes');
  const p = parseBuffer(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer, 'ads.xlsx', 'auto');
  same('Excel date cells (any time zone)', p.rows.map(r => r.date), ['2026-11-12', '2026-01-01']); eq('Excel spend', p.meta.totals!.spend, 100); ok('second sheet reported', p.warnings.some(w => /first sheet/.test(w))); }
same('toNumber', ['1,234.5', '(1,000)', '45%', '$2.5M', '-12', '12-', '1e3', '€ 1 234,50', 'n/a', ''].map(v => toNumber(v, v.includes('€'))), [1234.5, -1000, 45, 2500000, -12, -12, 1000, 1234.5, null, null]);
ok('detectEuro', detectEuro(['1.234,56', '12,5', '100']) && !detectEuro(['1,234.56', '12.5', '1,000']));
same('detectDateOrder', [detectDateOrder(['13/01/2026']).order, detectDateOrder(['01/13/2026']).order], ['DMY', 'MDY']);
same('parseDateText', ['2026-11-12T14:30:00Z', '12-Nov-26', 'November 12, 2026', 'Thu, 12 Nov 2026', '2026111214', '31/02/2026'].map(s => parseDateText(s, 'DMY')?.date ?? null), ['2026-11-12', '2026-11-12', '2026-11-12', '2026-11-12', '2026-11-12', null]);
same('csv: quotes, empty trailing cell, CRLF', parseCsv('a,b,c\r\n"x ""y""",,\r\n1,2,3'), [['a', 'b', 'c'], ['x "y"', '', ''], ['1', '2', '3']]);

/* ───────── C · scale ───────── */
section('C · one million rows');
{ const camps = Array.from({ length: 40 }, (_, i) => `Campaign ${i + 1}`), nets = ['Meta', 'Google Ads', 'LinkedIn', 'Display']; const N = 1_000_000, days = 365;
  let t0 = Date.now(); const parts: string[] = ['Date,Campaign,Platform,Ad name,Impressions,Clicks,Spend,Conversions,Revenue']; let sp = 0, rv = 0, ck = 0; let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < N; i++) { const d = shift('2025-11-13', i % days), c = camps[(i * 7) % 40], n = nets[(i * 7) % 4]; const clicks = 1 + Math.floor(rnd() * 50), spend = Math.round(rnd() * 5000) / 100, rev = Math.round(rnd() * 20000) / 100; sp += Math.round(spend * 100); rv += Math.round(rev * 100); ck += clicks; parts.push(`${d},${c},${n},Ad ${i % 977},${clicks * 30},${clicks},${spend},${i % 9 === 0 ? 1 : 0},${rev}`); }
  const buf = enc(parts.join('\n')); const gen = Date.now() - t0; t0 = Date.now();
  const p = parseBuffer(buf, 'big.csv', 'auto'); const parseMs = Date.now() - t0;
  eq('1M rows: spend total exact', Math.round(p.meta.totals!.spend * 100), sp, 1); eq('1M rows: revenue total exact', Math.round(p.meta.totals!.revenue * 100), rv, 1); eq('1M rows: clicks exact', p.meta.totals!.clicks, ck); ok('1M rows: rolled up to the reporting grain', p.rows.length <= 40 * 365 && p.meta.quality!.read === N, `${p.rows.length}`);
  t0 = Date.now(); const big: DocumentRecord = { id: 'big', ownerId: 'u', fileName: 'big.csv', fileSize: buf.byteLength, documentType: p.type, folderId: 'marketing-online', uploadedAt: '', uploadedBy: 'x', status: 'processed', meta: p.meta, rows: p.rows, includeInDashboard: true, includeInAssistant: true };
  const m = buildModel([big], { ...DEFAULT_SETTINGS, range: 365 }, NOW); const modelMs = Date.now() - t0; eq('1M rows: model spend equals the file', Math.round(m.marketing!.t.spend * 100), sp, 1);
  console.log(`  ${(buf.byteLength / 1048576).toFixed(0)} MB, ${N.toLocaleString()} rows: parse ${parseMs} ms, model ${modelMs} ms (generated in ${gen} ms)`);
  ok('1M rows: parsed in under 20 s', parseMs < 20000, `${parseMs} ms`); ok('1M rows: model in under 3 s', modelMs < 3000, `${modelMs} ms`);
  // wide data that cannot be rolled up: 300k distinct rows straight through the model
  const web: string[] = ['Date,Source,Landing page,Sessions,Key events']; let ws = 0; for (let i = 0; i < 300_000; i++) { const s = 1 + (i % 17); ws += s; web.push(`${shift('2025-11-13', i % days)},${['google / organic', 'google / cpc', '(direct) / (none)', 'facebook / paid'][i % 4]},/p/${i},${s},${i % 5 === 0 ? 1 : 0}`); }
  t0 = Date.now(); const pw = parseBuffer(enc(web.join('\n')), 'pages.csv', 'auto'); const wd: DocumentRecord = { ...big, id: 'w', fileName: 'pages.csv', documentType: pw.type, meta: pw.meta, rows: pw.rows };
  const m2 = buildModel([big, wd], { ...DEFAULT_SETTINGS, range: 365 }, NOW); const F = buildFacts([big, wd]); aggregate(F, { grain: 'week', from: F.from, to: F.to, groups: [], campaign: null, metric: 'sessions', breakdown: 'campaign' }); const ms = Date.now() - t0;
  eq('300k distinct rows: sessions exact', m2.web!.t.sessions, ws); ok('300k distinct rows: parse + model + explore under 12 s', ms < 12000, `${ms} ms`); console.log(`  300,000 distinct page rows + 14,600 paid rows: parse, model and Explore in ${ms} ms`);
}

/* ───────── D · commands, voice, AI ───────── */
section('D · commands, voice, AI guard');
{ const s = DEFAULT_SETTINGS; const m = buildModel(docs, s, NOW); const I = (t: string) => interpret(t, m, s);
  same('nav', [I('Open insights').type, (I('go to the campaign report') as { view: string }).view, (I('show me the data model') as { view: string }).view, (I('Settings') as { view: string }).view, (I('take me to explore.') as { view: string }).view], ['nav', 'campaign', 'datamodel', 'settings', 'explore']);
  same('period', [(I('show the last 30 days') as { range: number }).range, (I('set the period to 7 days') as { range: number }).range, (I('switch to 12 months') as { range: number }).range, (I('show the last quarter') as { range: number }).range], [30, 7, 365, 90]);
  same('questions are not mistaken for commands', [I('show me sessions by channel last week').type, I('what happened last week?').type, I('why did organic traffic drop').type, I('which invoices are overdue').type], ['ask', 'ask', 'ask', 'ask']);
  const a1 = I('message the SEO team about the organic drop'), a2 = I('send finance a reminder about overdue invoices'), a3 = I('book a meeting about the Display campaign'), a4 = I('email the first one');
  ok('message → organic insight', a1.type === 'act' && /organic/i.test(a1.insight.title) && a1.tab === 'message', JSON.stringify(a1).slice(0, 90)); ok('message → overdue invoices', a2.type === 'act' && /overdue|owes/i.test(a2.insight.title)); ok('meeting → Display', a3.type === 'act' && a3.tab === 'meeting' && /display/i.test(a3.insight.title)); ok('"the first one"', a4.type === 'act' && a4.insight.id === m.insights[0].id);
  same('other commands', [I('brief me').type, I('dark mode').type, I('stop').type, I('thanks').type, I('help').type, I('upload a file').type], ['brief', 'theme', 'stop', 'stop', 'help', 'upload']);
  ok('briefing names an owner and an action', /should/.test((I('brief me') as { say: string }).say) && !/undefined/.test((I('brief me') as { say: string }).say));
  ok('matchInsight returns null for nonsense', matchInsight('zzzz qqqq', m.insights) === null);
  const pa = periodAnswer('What happened during the last 7 days?', docs, s); ok('period question answered from the data', !!pa && /sessions/.test(pa) && !/NaN|undefined/.test(pa));
  // voice choice
  const voices = [{ name: 'Microsoft David - English (United States)', lang: 'en-US' }, { name: 'Google UK English Male', lang: 'en-GB' }, { name: 'Samantha', lang: 'en-US' }, { name: 'Google UK English Female', lang: 'en-GB' }, { name: 'Microsoft Sonia Online (Natural) - English (United Kingdom)', lang: 'en-GB' }, { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US' }, { name: 'Amélie', lang: 'fr-CA' }, { name: 'Daniel', lang: 'en-GB' }];
  same('voice ranking: female, natural, British first', [...voices].filter(v => voiceScore(v) > 0).sort((a, b) => voiceScore(b) - voiceScore(a)).map(v => v.name.split(' - ')[0]), ['Microsoft Sonia Online (Natural)', 'Microsoft Aria Online (Natural)', 'Google UK English Female', 'Samantha']);
  same('speech text', speechText('**$455K overdue** (ROAS 2.5×)\n- google / organic → down'), '455 thousand dollars overdue (return on ad spend 2.5 times ). google organic to down');
  ok('brief keeps the answer and two points', brief('**Answer.**\n\n- a\n- b\n- c\n- d\n\nDo this.').split('\n').length === 4);
  // AI guard: stated figures must exist in the computed data
  const dg = digest(m); const sp = Math.round(m.marketing!.t.spend);
  same('guard passes real figures', unverifiedNumbers(`Spend was $${sp.toLocaleString('en-US')} at ${Math.round(m.marketing!.roi)}% ROI across 6 channels in 2026.`, dg), []);
  same('guard flags an invented figure', unverifiedNumbers(`Spend was $${sp.toLocaleString('en-US')} and revenue will reach $9,876,543.`, dg), ['$9,876,543']);
  // provider round-trip against a local stand-in for an OpenAI-compatible model
  const seen: { path: string; auth?: string; body?: { model: string; messages: { role: string; content: string }[] } }[] = [];
  const server = http.createServer((req, res) => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => { seen.push({ path: req.url!, auth: req.headers.authorization, body: b ? JSON.parse(b) : undefined }); res.setHeader('content-type', 'application/json'); if (req.url === '/v1/models') res.end(JSON.stringify({ data: [{ id: 'local-large' }, { id: 'local-small' }] })); else if (req.url === '/v1/chat/completions') res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `**Spend was $${sp.toLocaleString('en-US')}.**\n- Revenue will be $9,876,543 next year` } }] })); else { res.statusCode = 404; res.end(JSON.stringify({ error: { message: 'nope' } })); } }); });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const port = (server.address() as { port: number }).port;
  const cfg = { provider: 'custom' as const, apiKey: '', model: 'local-large', baseUrl: `http://127.0.0.1:${port}/v1` };
  same('model list from the provider', await listModels(cfg), ['local-large', 'local-small']);
  ok('completion round-trip', (await complete('sys', [{ role: 'user', content: 'hi' }], cfg)).startsWith('**Spend was'));
  setLlm(cfg); const ans = await ask('How much did we spend?', m, s, [{ role: 'assistant', content: 'stray' }, { role: 'user', content: 'earlier' }, { role: 'assistant', content: 'reply' }]);
  ok('assistant uses the connected model', ans.engine === 'llm'); ok('its invented figure is flagged to the user', (ans.unverified ?? []).includes('$9,876,543') && /Check before use/.test(ans.text));
  const sent = seen[seen.length - 1].body!; ok('the model receives computed figures, never raw rows', sent.messages[0].role === 'system' && sent.messages[0].content.includes('"spend"') && sent.messages[0].content.length < 40000 && sent.messages[1].role === 'user');
  setLlm({ ...cfg, baseUrl: `http://127.0.0.1:${port}/missing` }); const fb = await ask('Which invoices are overdue?', m, s, []); ok('if the model fails, the built-in answer is given and says so', fb.engine === 'built-in' && /built-in answer/.test(fb.text) && /overdue/.test(fb.text));
  setLlm({ provider: 'none', apiKey: '', model: '', baseUrl: '' }); const bi = await ask('Which invoices are overdue?', m, s, []); ok('no model connected: answers still work', bi.engine === 'built-in' && bi.text.includes('overdue'));
  server.close();
}

console.log(`\n${fail ? '✗' : '✓'} ${pass} checks passed${fail ? `, ${fail} FAILED:\n - ` + fails.join('\n - ') : ''}  (TZ=${process.env.TZ ?? 'system'})`);
process.exit(fail ? 1 : 0);

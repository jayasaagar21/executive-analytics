import { sampleFiles } from '../src/lib/sample';
import { parseFile } from '../src/lib/parser';
import { buildModel, digest } from '../src/lib/analytics';
import { DEFAULT_SETTINGS, type DocumentRecord } from '../src/lib/types';

const t0 = Date.now();
const docs: DocumentRecord[] = [];
for (const s of sampleFiles(new Date('2026-11-12'))) {
  const p = await parseFile(s.file, 'auto');
  if (p.type !== s.type) throw new Error(`detectType: ${s.file.name} detected as ${p.type}`);
  console.log(s.file.name, p.type, p.rows.length, 'rows', p.meta.mapped.join(','), p.warnings);
  docs.push({ id: s.file.name, ownerId: 'u', fileName: s.file.name, fileSize: s.file.size, documentType: p.type, folderId: s.folder, uploadedAt: '', uploadedBy: 'x', status: 'processed', meta: p.meta, rows: p.rows, includeInDashboard: true, includeInAssistant: true, sample: true });
}
const NOW = new Date('2026-11-12T12:00:00'); const m = buildModel(docs, DEFAULT_SETTINGS, NOW);
console.log('ms', Date.now() - t0, 'asOf', m.asOf, 'revenueSource', m.revenueSource, 'forecast', m.forecast);
console.log('HEADLINE:', m.headline);
console.log('revenue', m.revenueMonthly.map(x => `${x.month}:${isNaN(x.revenue) ? '-' : Math.round(x.revenue / 1000)}k${x.forecast ? '/f' + Math.round(x.forecast / 1000) : ''}`).join(' '));
console.log('platforms', m.marketing!.platforms.map(p => `${p.name} roi${p.roi.toFixed(0)} cpa${p.cpa.toFixed(1)}`).join(' | '));
console.log('weekend/weekday cpa', m.marketing!.weekendCpa.toFixed(2), m.marketing!.weekdayCpa.toFixed(2));
console.log('anomalies', m.web!.anomalies.map(a => `${a.source} ${(a.change * 100).toFixed(0)}%`));
console.log('finance', { inv: m.finance!.invoiced, out: m.finance!.outstanding, od: m.finance!.overdue, n: m.finance!.overdueList.length }, m.finance!.dtp.slice(-6).map(d => d.days.toFixed(0)).join(','));
console.log('aging', m.finance!.aging.map(a => `${a.label}:${a.count}`).join(' '));
console.log('customers', m.customers!.segments.map(g => `${g.name} churn${(g.churnRate * 100).toFixed(0)} curve${g.curve.join('/')}`));
console.log('funnel', m.funnel.map(f => `${f.stage}:${f.value}`).join(' > '));
console.log('INSIGHTS'); for (const i of m.insights) console.log(' -', i.severity, i.title, '|', i.body);
console.log('digest bytes', JSON.stringify(digest(m)).length);
for (const range of [7, 30, 365] as const) { const mm = buildModel(docs, { ...DEFAULT_SETTINGS, range }, NOW); console.log('range', range, 'insights', mm.insights.length, mm.headline.slice(0, 90)); }

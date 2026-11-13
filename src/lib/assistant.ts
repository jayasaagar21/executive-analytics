/**
 * The assistant answers from the same Model the dashboards use.
 * Engines, in order of preference:
 *   1. Supabase Edge Function "ask" (Claude, key kept server-side)  — cloud mode
 *   2. Claude through the viewer's account                           — when running as a Claude artifact
 *   3. Built-in answers computed from the data                       — always available, no AI needed
 */
import { supabase } from './supabase';
import { digest, money, type Model } from './analytics';
export { money };
import type { Settings } from './types';

export type Engine = 'cloud' | 'claude' | 'built-in';
export interface Answer { text: string; engine: Engine; sources: string[] }
type Msg = { role: 'user' | 'assistant'; content: string };

interface SampleFn { (input: string | Msg[], opts?: Record<string, unknown>): Promise<{ text: string }> }
let samplePromise: Promise<SampleFn | null> | null = null;
function claudeSample(): Promise<SampleFn | null> {
  const c = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
  if (!c?.use) return Promise.resolve(null);
  return (samplePromise ??= c.use('sample').then(s => (s as SampleFn) ?? null).catch(() => null));
}
export async function availableEngine(): Promise<Engine> { if (supabase) return 'cloud'; return (await claudeSample()) ? 'claude' : 'built-in'; }

export async function ask(question: string, m: Model, s: Settings, history: Msg[], onText?: (t: string) => void): Promise<Answer> {
  const dg = digest(m); const sources = m.sources.length ? m.sources : [];
  if (supabase) {
    const { data, error } = await supabase.functions.invoke('ask', { body: { question, digest: dg, history: history.slice(-8) } });
    if (!error && data?.text) return { text: data.text, engine: 'cloud', sources };
  }
  const sample = await claudeSample();
  if (sample) {
    try {
      const sys = `You are the analytics assistant in an executive dashboard. Answer using ONLY this JSON data (currency ${s.currency}); if it isn't there, say which upload would answer it. Lead with a one-sentence answer, then up to five "- " bullets with the supporting numbers, then one recommended action. Use **bold** for key figures. No tables. Under 160 words.\n\nDATA: ${JSON.stringify(dg)}`;
      const res = await sample([{ role: 'user', content: sys }, { role: 'assistant', content: 'Understood.' }, ...history.slice(-6), { role: 'user', content: question }], { modelTier: 'default', cache: false, onText: onText ? ({ text }: { text: string }) => onText(text) : undefined });
      if (res.text) return { text: res.text, engine: 'claude', sources };
    } catch { /* fall through to built-in */ }
  }
  return { text: builtIn(question, m, s), engine: 'built-in', sources };
}

/* ─────────────── built-in answers ─────────────── */
const k = (n: number) => Math.round(n).toLocaleString('en-US');

export function builtIn(q0: string, m: Model, s: Settings): string {
  const q = q0.toLowerCase(); const $ = (n: number) => money(n, s.currency);
  if (!m.has.any) return 'There is no data yet. Upload a marketing, website, invoice or customer file on the **Documents** page, or load the sample workspace, and ask again.';
  const per = `the last ${m.rangeDays} days`;
  const mk = m.marketing, web = m.web, fin = m.finance, cus = m.customers;
  const need = (what: string) => `I don't have ${what} data yet. Upload a ${what} file on the Documents page and I can answer that.`;

  if (/(drop|fall|fell|decline|down|why|anomal|spike)/.test(q) && web?.anomalies.length) {
    const a = web.anomalies[0];
    return `**${a.source} traffic ${a.change < 0 ? 'fell' : 'rose'} ${Math.abs(a.change * 100).toFixed(0)}%** over the last 5 days.\n\n- Last 5 days: **${k(a.recent)}** sessions a day\n- 4 weeks before: **${k(a.baseline)}** a day\n${web.anomalies.slice(1, 3).map(x => `- ${x.source} also moved ${(x.change * 100).toFixed(0)}%`).join('\n')}\n\nThe data shows *when* and *where*, not *why*. Check tracking tags, recent site releases and search ranking changes for ${a.source}.`;
  }
  if (/(invoice|overdue|paid|payment|cash|receivable|owe|client)/.test(q)) {
    if (!fin) return need('invoice');
    return `**${$(fin.outstanding)} is outstanding, ${$(fin.overdue)} of it overdue** across ${fin.overdueList.length} invoices.\n\n${fin.overdueList.slice(0, 5).map(r => `- ${r.client}: **${$(Number(r.amount))}**, ${r.daysOutstanding} days late (${r.invoiceNumber})`).join('\n')}\n- Days to pay lately: **${fin.dtp.slice(-1)[0]?.days.toFixed(0) ?? '–'}** days\n\nChase the oldest balances first; anything past 60 days is the biggest cash risk.`;
  }
  if (/(churn|retention|customer|segment|ltv|lifetime)/.test(q)) {
    if (!cus) return need('customer');
    const w = [...cus.segments].sort((a, b) => b.churnRate - a.churnRate)[0];
    return `**Overall churn is ${(cus.churnRate * 100).toFixed(0)}%** (${k(cus.churned)} of ${k(cus.total)} customers); ${w.name} is highest at **${(w.churnRate * 100).toFixed(0)}%**.\n\n${cus.segments.map(g => `- ${g.name}: ${k(g.count)} customers, ${(g.churnRate * 100).toFixed(0)}% churn, ${$(g.ltv)} average lifetime value`).join('\n')}\n\nStart retention work with ${w.name}: it combines the highest churn with ${w.ltv > cus.ltv ? 'above' : 'below'}-average value.`;
  }
  if (/(traffic|website|session|visitor|page|bounce|source)/.test(q)) {
    if (!web) return need('website');
    const ch = (a: number, b: number) => (b ? `${a >= b ? '+' : ''}${(((a - b) / b) * 100).toFixed(0)}%` : 'new');
    return `**${k(web.t.sessions)} sessions** in ${per} (${ch(web.t.sessions, web.p.sessions)}), bounce rate **${web.t.bounce.toFixed(1)}%**.\n\n${web.sources.slice(0, 5).map(x => `- ${x.name}: ${k(x.sessions)} sessions (${ch(x.sessions, x.prev.sessions)}), ${x.bounce.toFixed(0)}% bounce`).join('\n')}\n${web.pages.length > 1 ? `- Best converting page: **${[...web.pages].sort((a, b) => b.conversions / Math.max(1, b.sessions) - a.conversions / Math.max(1, a.sessions))[0].name}**` : ''}`;
  }
  if (/(forecast|predict|next month|target|on track|revenue)/.test(q)) {
    const done = m.revenueMonthly.filter(x => !isNaN(x.revenue) && x.revenue > 0);
    const hit = done.filter(x => x.revenue >= x.target).length;
    return `${m.forecast ? `**Next month is on course for ${$(m.forecast.next)}** against a ${$(s.monthlyTarget)} target.` : `Revenue history is too short to forecast.`}\n\n${done.slice(-4).map(x => `- ${x.month}: ${$(x.revenue)}${x.revenue >= x.target ? ' ✓ on target' : ''}`).join('\n')}\n- ${hit} of the last ${done.length} months hit target\n- Revenue is taken from ${m.revenueSource === 'invoices' ? 'invoices issued' : 'campaign revenue'}`;
  }
  if (/(platform|channel|linkedin|google|facebook|email|instagram|display|budget|spend|cpa|roi|campaign|marketing|ad)/.test(q)) {
    if (!mk) return need('marketing');
    const named = mk.platforms.find(p => q.includes(p.name.toLowerCase()));
    if (named) return `**${named.name} returned ${named.roi.toFixed(0)}%** on ${$(named.spend)} in ${per}.\n\n- Revenue: **${$(named.revenue)}**\n- Conversions: ${k(named.conversions)} at **${$(named.cpa)}** each\n- CTR ${named.ctr.toFixed(2)}%, conversion rate ${named.cvr.toFixed(2)}%\n- Benchmark: ${s.roiBenchmark}% (${named.roi >= s.roiBenchmark ? 'above' : 'below'})`;
    if (/(campaign|best|top|worst)/.test(q)) { const c = mk.campaigns; return `**${c[0].name} (${c[0].platform}) leads at ${c[0].roi.toFixed(0)}% ROI** in ${per}.\n\n${c.slice(0, 5).map((x, i) => `- ${i + 1}. ${x.name}: ${x.roi.toFixed(0)}% ROI, ${$(x.spend)} spend, ${$(x.cpa)} CPA`).join('\n')}\n- Weakest: ${c[c.length - 1].name} at ${c[c.length - 1].roi.toFixed(0)}%\n\nShift budget from the bottom two toward the top two and re-check CPA after two weeks.`; }
    return `**Marketing returned ${mk.roi.toFixed(0)}%** on ${$(mk.t.spend)} of spend in ${per}.\n\n${mk.platforms.map(p => `- ${p.name}: ${p.roi.toFixed(0)}% ROI, ${$(p.spend)} spend, ${$(p.cpa)} CPA`).join('\n')}\n- Weekend CPA ${$(mk.weekendCpa)} vs weekday ${$(mk.weekdayCpa)}${mk.estimated ? `\n\nRevenue is estimated at ${$(s.avgOrderValue)} per conversion because the file had no revenue column.` : ''}`;
  }
  // summary
  const lines: string[] = [];
  if (mk) lines.push(`- Marketing: ${$(mk.t.spend)} spend, ${$(mk.t.revenue)} revenue, **${mk.roi.toFixed(0)}% ROI**`);
  if (web) lines.push(`- Website: ${k(web.t.sessions)} sessions, ${web.t.bounce.toFixed(0)}% bounce`);
  if (fin) lines.push(`- Invoices: ${$(fin.outstanding)} outstanding, **${$(fin.overdue)} overdue**`);
  if (cus) lines.push(`- Customers: ${k(cus.active)} active, ${(cus.churnRate * 100).toFixed(0)}% churn`);
  const top = m.insights.slice(0, 3);
  return `${m.headline}\n\n${lines.join('\n')}${top.length ? `\n\n**Needs attention**\n${top.map(i => `- ${i.title}`).join('\n')}` : ''}`;
}

export function suggestions(m: Model): string[] {
  const out: string[] = ['Give me a summary of the business'];
  if (m.web?.anomalies.length) out.push(`Why did ${m.web.anomalies[0].source} traffic ${m.web.anomalies[0].change < 0 ? 'drop' : 'jump'}?`);
  if (m.marketing) out.push('Which campaigns have the best ROI?', `How is ${m.marketing.platforms[0]?.name ?? 'Google'} performing?`);
  if (m.finance) out.push('Which invoices are overdue?');
  if (m.customers) out.push('Which segment is churning most?');
  if (m.forecast) out.push('Are we on track for next month?');
  return out.slice(0, 6);
}

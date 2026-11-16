/**
 * The assistant answers from the same Model the dashboards use.
 * Every figure is computed in the browser first; a model, when one is connected, only phrases the answer.
 * Engines, in order:
 *   1. The AI model the user connected in Settings (Claude, GPT, Gemini, or their own)   — optional
 *   2. The workspace's server-side model, if this deployment has one                      — optional
 *   3. Built-in answers computed from the data                                            — always there
 */
import { supabase } from './supabase';
import { digest, money, type Model } from './analytics';
export { money };
import type { Settings } from './types';
import { complete, llmReady, unverifiedNumbers } from './llm';

export type Engine = 'llm' | 'cloud' | 'claude' | 'built-in';
export interface Answer { text: string; engine: Engine; sources: string[]; unverified?: string[] }
type Msg = { role: 'user' | 'assistant'; content: string };

interface SampleFn { (input: string | Msg[], opts?: Record<string, unknown>): Promise<{ text: string }> }
let samplePromise: Promise<SampleFn | null> | null = null;
function claudeSample(): Promise<SampleFn | null> {
  const c = typeof window === 'undefined' ? undefined : (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
  if (!c?.use) return Promise.resolve(null);
  return (samplePromise ??= c.use('sample').then(s => (s as SampleFn) ?? null).catch(() => null));
}
export async function availableEngine(): Promise<Engine> { if (llmReady()) return 'llm'; if (supabase) return 'cloud'; return (await claudeSample()) ? 'claude' : 'built-in'; }

const systemPrompt = (s: Settings, dg: unknown) => `You are the analytics assistant inside an executive dashboard. Answer using ONLY the JSON data below (currency ${s.currency}). Quote figures exactly as they appear there; do not estimate, extrapolate or invent a number. If the data cannot answer the question, say which upload would. Format: one sentence with the answer first, then up to five "- " bullets with the supporting numbers, then one recommended action naming who should do it. Use **bold** for key figures. No tables. Under 150 words.\n\nDATA: ${JSON.stringify(dg)}`;
const turns = (h: Msg[]) => { const x = h.filter(m => m.content).slice(-6); while (x.length && x[0].role !== 'user') x.shift(); return x.filter((m, i) => i === 0 || m.role !== x[i - 1].role); };

export async function ask(question: string, m: Model, s: Settings, history: Msg[], onText?: (t: string) => void): Promise<Answer> {
  const dg = digest(m); const sources = m.sources.length ? m.sources : []; let note = '';
  if (llmReady()) {
    try {
      const h = turns(history); if (h.length && h[h.length - 1].role === 'user') h.pop();
      const text = await complete(systemPrompt(s, dg), [...h, { role: 'user', content: question }]);
      if (text) { const bad = unverifiedNumbers(text, dg); return { text: bad.length ? `${text}\n\n*Check before use: ${bad.slice(0, 6).join(', ')} ${bad.length > 1 ? 'do' : 'does'} not appear in your data as stated. The AI model worked ${bad.length > 1 ? 'them' : 'it'} out.*` : text, engine: 'llm', sources, unverified: bad }; }
    } catch (e) { note = `\n\n*The AI model did not answer (${e instanceof Error ? e.message : 'error'}), so this is the built-in answer.*`; }
  } else {
    if (supabase) {
      const { data, error } = await supabase.functions.invoke('ask', { body: { question, digest: dg, history: history.slice(-8) } });
      if (!error && data?.text) return { text: data.text, engine: 'cloud', sources };
    }
    const sample = await claudeSample();
    if (sample) {
      try {
        const res = await sample([{ role: 'user', content: systemPrompt(s, dg) }, { role: 'assistant', content: 'Understood.' }, ...history.slice(-6), { role: 'user', content: question }], { modelTier: 'default', cache: false, onText: onText ? ({ text }: { text: string }) => onText(text) : undefined });
        if (res.text) return { text: res.text, engine: 'claude', sources };
      } catch { /* fall through to built-in */ }
    }
  }
  return { text: builtIn(question, m, s) + note, engine: 'built-in', sources };
}

/** Rewrite a drafted message with the connected model. Returns null when no model is connected or it fails. */
export async function rewrite(prompt: string): Promise<string | null> {
  try {
    if (llmReady()) return (await complete('You edit short business messages. Keep every number, name and date exactly as given. Return only the message body, no preamble.', [{ role: 'user', content: prompt }], undefined, 500)) || null;
    const sample = await claudeSample(); if (sample) return (await sample(prompt, { modelTier: 'default', cache: false })).text || null;
  } catch { /* keep the draft */ }
  return null;
}

/* ─────────────── built-in answers ─────────────── */
const k = (n: number) => Math.round(n).toLocaleString('en-US');

export function builtIn(q0: string, m: Model, s: Settings): string {
  const q = q0.toLowerCase(); const $ = (n: number) => money(n, s.currency);
  if (!m.has.any) return 'There is no data yet. Upload a marketing, website, invoice or customer file on the **Documents** page, or load the sample workspace, and ask again.';
  const per = `the last ${m.rangeDays} days`;
  const mk = m.marketing, web = m.web, fin = m.finance, cus = m.customers;
  const need = (what: string) => `I don't have ${what} data yet. Upload a ${what} file on the Documents page and I can answer that.`;

  const cr = m.campaign, dm = m.data;
  const list = (fs: { title: string; detail: string }[]) => fs.map(f => `- **${f.title}.** ${f.detail}`).join('\n');
  if (/(what should (we|i) do|next steps?|action items?|who should|what needs to be done|to.?do)/.test(q)) {
    const top = m.insights.filter(i => i.severity === 'critical' || i.severity === 'warning').slice(0, 5);
    const team = (i: { id: string; title: string; source: string }) => { const t = (i.id + ' ' + i.title + ' ' + i.source).toLowerCase(); return /tag|utm|claim|recorded/.test(t) ? 'Analytics & tracking' : /churn|ordered|at-risk/.test(t) ? 'Sales & accounts' : /invoice|overdue|owes|paying/.test(t) ? 'Finance & collections' : /organic|ranking|search|referral/.test(t) ? 'SEO & web' : /social|reel|post/.test(t) ? 'Social & content' : /target|forecast/.test(t) ? 'Leadership' : 'Paid media'; };
    return `**${top.length} things need an owner this week:**\n\n${top.map(i => `- **${i.title}**: ${team(i)}. ${i.action}`).join('\n')}\n\nUse **Take action** on each to email the owner, book a meeting and add follow-ups; they're tracked in **Actions**.`;
  }
  if (cr && /(went well|worked|went right|wins|what.*good)/.test(q) && !/(wrong|didn)/.test(q)) return `**What went well in ${per}:**\n\n${list(cr.well) || '- Nothing stands out yet.'}\n\n${cr.actions[0] ?? ''}`;
  if (cr && /(went wrong|didn.?t work|problem|issue|what.*bad)/.test(q) && !/(well|right)/.test(q)) return `**What went wrong in ${per}:**\n\n${list(cr.wrong) || '- No problems found.'}\n\n**Next:** ${cr.actions.slice(0, 2).join(' ')}`;
  if (cr && /(well.*wrong|wrong.*well|campaign report|how did (the |our )?campaigns?|campaign summary|marketing summary)/.test(q)) return `${cr.summary}\n\n**Went well**\n${list(cr.well.slice(0, 3))}\n\n**Went wrong**\n${list(cr.wrong.slice(0, 3))}\n\n**Do next:** ${cr.actions[0] ?? ''}`;
  if (/(relationship|connect|join|data model|linked|related)/.test(q)) return dm.relations.length ? `**${dm.relations.length} relationships connect your ${dm.sources.length} sources**${dm.calendar ? `, plus a shared calendar of ${dm.calendar.days} days` : ''}.\n\n${dm.relations.map(r => `- ${r.a.type}.${r.a.field} ↔ ${r.b.type}.${r.b.field}: ${r.method} match ${r.matched}/${r.of}, ${r.cardinality}. ${r.usedFor}.`).join('\n')}\n\nSee **Data model** for the diagram and the SQL schema.` : 'No relationships yet: upload two sources that share a column such as campaign, client or page.';
  if (dm.customers360 && /(at risk|risk.*owe|owe.*risk|churn.*owe|owe.*churn|customer 360|stopped ordering)/.test(q)) { const fl = dm.customers360.filter(c => c.flag !== 'ok'); return fl.length ? `**${fl.length} account${fl.length > 1 ? 's' : ''} owe money and look at risk** (invoices joined to the CRM).\n\n${fl.map(c => `- **${c.crmName}** (${c.segment}, ${c.status}): ${$(c.overdue)} overdue, last order ${c.daysSinceOrder} days ago`).join('\n')}\n\nCollect first, then find out why orders stopped.` : 'No overdue client is also inactive in the CRM.'; }
  if (cr?.social && /(organic social|instagram|linkedin post|reel|carousel|posts?\b|social media)/.test(q)) { const s0 = cr.social; return `**${s0.posts} organic posts reached ${k(s0.reach)} people** at ${(s0.engRate * 100).toFixed(1)}% engagement in ${per}.\n\n${s0.byPlatform.map(p => `- ${p.platform}: ${p.posts} posts, ${k(p.reach)} reach, ${(p.engRate * 100).toFixed(1)}% engagement, ${k(p.sessions)} site sessions converting at ${(p.convRate * 100).toFixed(1)}%`).join('\n')}\n- Best format: ${s0.byType[0] ? `${s0.byType[0].platform} ${s0.byType[0].type} (${(s0.byType[0].engRate * 100).toFixed(1)}%)` : '–'}`; }
  if (dm.campaigns && /(utm|not set|tagg|tracking|attribution)/.test(q)) { const bad = dm.campaigns.filter(c => c.tagged < 0.5); return bad.length ? `**${bad.map(c => c.campaign).join(', ')} ${bad.length > 1 ? 'have' : 'has'} a tracking gap.**\n\n${bad.map(c => `- ${k(c.clicks)} ad clicks but ${k(c.sessions)} tagged sessions (${(c.tagged * 100).toFixed(0)}%)`).join('\n')}${dm.untagged ? `\n- ${k(dm.untagged.sessions)} ${dm.untagged.source} sessions arrive as “(not set)”` : ''}\n\nFix the UTM campaign tag on the ad URLs.` : 'Every campaign arrives on the site with its tag (above 50% of clicks).'; }
  if (/(drop|fall|fell|decline|down|why|anomal|spike)/.test(q) && web?.anomalies.length) {
    const a = web.anomalies[0];
    return `**${a.source} traffic ${a.change < 0 ? 'fell' : 'rose'} ${Math.abs(a.change * 100).toFixed(0)}%** over the last 5 days.\n\n- Last 5 days: **${k(a.recent)}** sessions a day\n- 4 weeks before: **${k(a.baseline)}** a day\n${web.anomalies.slice(1, 3).map(x => `- ${x.source} also moved ${(x.change * 100).toFixed(0)}%`).join('\n')}\n\nThe data shows *when* and *where*, not *why*. Check tracking tags, recent site releases and search ranking changes for ${a.source}.${(() => { const w = m.campaign?.wrong.find(f => f.kind === 'Explained'); return w && /organic/.test(a.source) ? `\n\n**Search Console explains it:** ${w.title.replace(/^Why: /, '')}. ${w.detail}` : ''; })()}`;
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
  if (/(forecast|predict|next month|target|on track|revenue)/.test(q) && !/(budget|channel|platform|spend|campaign)/.test(q)) {
    const done = m.revenueMonthly.filter(x => !isNaN(x.revenue) && x.revenue > 0);
    const hit = done.filter(x => x.revenue >= x.target).length;
    return `${m.forecast ? `**Next month is on course for ${$(m.forecast.next)}** against a ${$(s.monthlyTarget)} target.` : `Revenue history is too short to forecast.`}\n\n${done.slice(-4).map(x => `- ${x.month}: ${$(x.revenue)}${x.revenue >= x.target ? ' ✓ on target' : ''}`).join('\n')}\n- ${hit} of the last ${done.length} months hit target\n- Revenue is taken from ${m.revenueSource === 'invoices' ? 'invoices issued' : 'campaign revenue'}`;
  }
  if (/(platform|channel|linkedin|google|facebook|email|instagram|display|budget|spend|cpa|roi|campaign|marketing|ad)/.test(q)) {
    if (!mk) return need('marketing');
    const named = mk.platforms.find(p => q.includes(p.name.toLowerCase()));
    if (named) return `**${named.name} returned ${named.roi.toFixed(0)}%** on ${$(named.spend)} in ${per}.\n\n- Revenue: **${$(named.revenue)}**\n- Conversions: ${k(named.conversions)} at **${$(named.cpa)}** each\n- CTR ${named.ctr.toFixed(2)}%, conversion rate ${named.cvr.toFixed(2)}%\n- Benchmark: ${s.roiBenchmark}% (${named.roi >= s.roiBenchmark ? 'above' : 'below'})`;
    if (/(budget|more|shift|move|invest|allocate|cut)/.test(q) && mk.platforms.length > 1) {
      const by = [...mk.platforms].sort((a, b) => b.roi - a.roi), top = by[0], second = by[1], low = by[by.length - 1];
      return `**Give more budget to ${top.name}** (${top.roi.toFixed(0)}% ROI, ${$(top.cpa)} per conversion)${second.roi >= s.roiBenchmark ? ` and ${second.name} (${second.roi.toFixed(0)}%)` : ''}, both above your ${s.roiBenchmark}% benchmark.\n\n${by.map(p => `- ${p.name}: ${p.roi.toFixed(0)}% ROI on ${$(p.spend)}${p.roi >= s.roiBenchmark ? '' : ' (below benchmark)'}`).join('\n')}\n\nFund it from ${low.name}, which returned ${low.roi.toFixed(0)}% on ${$(low.spend)}. ${mk.weekendCpa < mk.weekdayCpa ? `Weekend conversions also cost less (${$(mk.weekendCpa)} vs ${$(mk.weekdayCpa)}), so weight new spend toward weekends. ` : ''}Move it in steps and check that CPA holds as spend rises.`;
    }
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
  const out: string[] = [m.campaign ? 'What went well and what went wrong?' : 'Give me a summary of the business'];
  if (m.data.customers360?.some(c => c.flag !== 'ok')) out.push('Which overdue clients are also at risk?');
  out.push('What should we do this week?', 'What happened during the last 7 days?');
  if (m.web?.anomalies.length) out.push(`Why did ${m.web.anomalies[0].source} traffic ${m.web.anomalies[0].change < 0 ? 'drop' : 'jump'}?`);
  if (m.marketing) out.push('Which campaigns have the best ROI?', `How is ${m.marketing.platforms[0]?.name ?? 'Google'} performing?`);
  if (m.finance) out.push('Which invoices are overdue?');
  if (m.customers) out.push('Which segment is churning most?');
  if (m.forecast) out.push('Are we on track for next month?');
  return out.slice(0, 8);
}

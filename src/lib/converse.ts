/**
 * One place that understands what the user said or typed.
 *   command  → something the app does (open a screen, change the period, prepare a message, read the briefing)
 *   question → answered from the data (a period question by the Explore engine, anything else by the assistant)
 * Commands are recognised by rules, so they work with no AI model connected.
 */
import type { Insight, Model } from './analytics';
import type { DocumentRecord, Settings } from './types';
import { ask, type Answer } from './assistant';
import { aggregate, buildFacts, narrate, parseAsk, type Facts } from './explore';
import { areaOf } from './actions';

export type ViewId = 'dashboard' | 'explore' | 'campaign' | 'reports' | 'analytics' | 'insights' | 'actions' | 'documents' | 'datamodel' | 'assistant' | 'settings';
export type Command =
  | { type: 'nav'; view: ViewId; say: string }
  | { type: 'range'; range: 7 | 30 | 90 | 365; say: string }
  | { type: 'theme'; theme: 'dark' | 'light'; say: string }
  | { type: 'act'; insight: Insight; tab: 'message' | 'meeting'; say: string }
  | { type: 'brief'; say: string }
  | { type: 'upload'; say: string }
  | { type: 'stop'; say: string }
  | { type: 'help'; say: string }
  | { type: 'ask'; question: string };

const VIEWS: [RegExp, ViewId, string][] = [
  [/\b(overview|dashboard|home( page| screen)?|summary page)\b/, 'dashboard', 'Overview'], [/\bexplor/, 'explore', 'Explore'], [/\bcampaign report|\bcampaigns? (page|screen|tab)\b/, 'campaign', 'the campaign report'],
  [/\breport(s|ing)?\b/, 'reports', 'Reports'], [/\banalytics\b/, 'analytics', 'Analytics'], [/\binsights?\b/, 'insights', 'Insights'], [/\b(actions?|to.?do list|tasks?|follow.?ups?)\b/, 'actions', 'Actions'],
  [/\b(documents?|files|uploads)\b/, 'documents', 'Documents'], [/\bdata model|relationships?|schema\b/, 'datamodel', 'the data model'], [/\b(assistant|chat)\b/, 'assistant', 'the assistant'], [/\bsettings?|preferences\b/, 'settings', 'Settings'],
];
const ORD: [RegExp, number][] = [[/\b(first|top|number one|1st|biggest|most urgent|main)\b/, 0], [/\b(second|number two|2nd)\b/, 1], [/\b(third|number three|3rd)\b/, 2], [/\b(fourth|4th)\b/, 3], [/\b(fifth|5th)\b/, 4]];
const STOP = new Set('the a an about on for to of and or that this it is are was with our my please can you could would will team send email message mail write draft schedule book set up meeting call them regarding re insight issue problem one'.split(' '));

const teamName = (i: Insight, s: Settings) => (s.teams ?? []).find(t => t.areas.includes(areaOf(i)))?.team ?? 'the owning team';
/** The insight a spoken phrase refers to: by position ("the second one") or by its words ("the organic drop", "Display"). */
export function matchInsight(text: string, insights: Insight[]): Insight | null {
  const open = insights.filter(i => i.severity === 'critical' || i.severity === 'warning').concat(insights.filter(i => i.severity !== 'critical' && i.severity !== 'warning'));
  if (!open.length) return null;
  const words = text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length > 2 && !STOP.has(w));
  let best: Insight | null = null, score = 0;
  for (const i of open) { const hay = (i.title + ' ' + i.source + ' ' + areaOf(i) + ' ' + i.id).toLowerCase(); let sc = 0; for (const w of words) if (hay.includes(w) || (w.endsWith('s') && hay.includes(w.slice(0, -1)))) sc += w.length > 5 ? 2 : 1; if (sc > score) { score = sc; best = i; } }
  if (best && score >= 1) return best;
  for (const [re, n] of ORD) if (re.test(text.toLowerCase()) && open[n]) return open[n];
  return words.length ? null : open[0];
}

export function briefing(m: Model, s: Settings): string {
  if (!m.has.any) return 'There is no data yet. Upload a report or load the sample workspace.';
  const top = m.insights.filter(i => i.severity === 'critical' || i.severity === 'warning').slice(0, 3);
  if (!top.length) return `${m.headline} Nothing needs a decision right now.`;
  return `${m.headline.split('. ')[0]}.\n${top.map((i, n) => `${['First', 'Second', 'Third'][n]}: ${i.title}. ${teamName(i, s)} should ${i.action.charAt(0).toLowerCase()}${i.action.slice(1)}`).join('\n')}\nSay “message the first one” and I will draft it.`;
}

export function interpret(raw: string, m: Model, s: Settings): Command {
  const q = raw.toLowerCase().replace(/[.?!,]+$/g, '').replace(/^(hey|ok|okay|hi|hello)[, ]+(assistant|analytics|there)?[, ]*/, '').replace(/^(please|can you|could you|would you|i want to|i'd like to|let's)\s+/, '').trim();
  if (!q) return { type: 'ask', question: raw };
  if (/^(stop|cancel|quiet|be quiet|shut up|never ?mind|that'?s all|that is all|thank you|thanks|pause|enough)\b/.test(q)) return { type: 'stop', say: '' };
  if (/^(help|what can (you|i) (do|say)|what do you understand|commands?)\b/.test(q)) return { type: 'help', say: 'You can say: open insights. Show the last 30 days. Brief me. Message the SEO team about the organic drop. Book a meeting about overdue invoices. Or ask anything, like: why did organic traffic fall, or what happened last week.' };
  if (/\b(dark|night) (mode|theme)\b/.test(q)) return { type: 'theme', theme: 'dark', say: 'Dark mode is on.' };
  if (/\b(light|day) (mode|theme)\b/.test(q)) return { type: 'theme', theme: 'light', say: 'Light mode is on.' };
  if (/^(upload|add|import)( a| some| new| more)? (data|file|files|report|reports|spreadsheet)/.test(q)) return { type: 'upload', say: 'Opening the upload window.' };
  // period of the whole dashboard: "set the period to 30 days", "show the last quarter", "switch to 12 months"
  const per = q.match(/^(?:set|change|switch|make|show|use)(?: me)?(?: the| to the)?(?: period| range| time ?frame| dashboard| view)?(?: to| for)?(?: the)?(?: last| past)? ?(7|seven|30|thirty|90|ninety|12|twelve|365)? ?(days?|weeks?|months?|quarter|year)$/);
  if (per) { const n = per[1], u = per[2]; const range = u.startsWith('week') || n === '7' || n === 'seven' ? 7 : u.startsWith('quarter') || n === '90' || n === 'ninety' ? 90 : u.startsWith('year') || n === '12' || n === 'twelve' || n === '365' ? 365 : 30; return { type: 'range', range, say: `Showing the last ${range === 365 ? '12 months' : range + ' days'}.` }; }
  // act on an insight
  const wantsMsg = /^(send|email|e-mail|mail|message|write|draft|tell|notify|ping|alert|remind)\b/.test(q), wantsMeet = /^(book|schedule|set ?up|arrange|plan|organi[sz]e|create)\b.*\b(meeting|call|sync|review)\b/.test(q);
  if (wantsMsg || wantsMeet) {
    const i = matchInsight(q, m.insights);
    if (!i) return { type: 'ask', question: raw };
    return { type: 'act', insight: i, tab: wantsMeet ? 'meeting' : 'message', say: wantsMeet ? `The meeting with ${teamName(i, s)} about ${i.title} is ready. Press Add to calendar to confirm.` : `The message to ${teamName(i, s)} about ${i.title} is ready. Press Send to send it.` };
  }
  if (/^(brief me|briefing|give me (a|the|my) (briefing|brief|headlines|rundown|update)|what needs (my )?attention|(read|tell me|what are)( me)?( the| my)?( top| main| key| latest)? (insights|priorities|headlines)|catch me up|morning (brief|update)|status update)/.test(q)) return { type: 'brief', say: briefing(m, s) };
  // navigation: needs a "go" verb, or is nothing but the screen's name
  const go = q.match(/^(?:open|go to|go back to|show(?: me)?|take me to|switch to|navigate to|bring up|view|see|display)(?: the| my)? (.+)$/);
  const target = go ? go[1] : q;
  if (go || q.split(' ').length <= 2) for (const [re, view, label] of VIEWS) if (re.test(target) && (go ? !/\b(last|why|how|what|which|who|when|drop|fell|trend|by |for |in |during|week|month|yesterday|today)\b/.test(target) : true)) return { type: 'nav', view, say: `Here is ${label}.` };
  return { type: 'ask', question: raw };
}

/* ── questions ── */
const factCache = new WeakMap<DocumentRecord[], Facts>();
const k = (n: number) => { const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : a >= 1e4 ? (n / 1e3).toFixed(0) + 'K' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : Math.round(n).toLocaleString('en-US'); };
/** "What happened during the week of Nov 2?" → answered by the same engine as Explore. Null when it isn't a period question. */
export function periodAnswer(q: string, docs: DocumentRecord[], s: Settings): string | null {
  if (/(should|what to do|action|priorit|who owes|wrong|went well)/i.test(q) || !/(week of|during|between|from .+ to|(last|past) \d+ (day|week|month|hour)|yesterday|today|last week|this week|last month|this month|hourly|in (january|february|march|april|may|june|july|august|september|october|november|december))/i.test(q)) return null;
  let facts = factCache.get(docs); if (!facts) factCache.set(docs, (facts = buildFacts(docs)));
  if (!facts.daily.length) return null;
  const v0 = parseAsk(q, { asOf: facts.to, from: facts.from, hourFrom: facts.hourFrom, campaigns: facts.campaigns }).view;
  if (!v0.from || !v0.to) return null;
  const v = { grain: v0.grain ?? 'day', from: v0.from, to: v0.to, groups: v0.groups ?? [], campaign: v0.campaign ?? null, metric: v0.metric ?? 'sessions', breakdown: 'group' as const };
  const sym = { USD: '$', INR: '₹', EUR: '€', GBP: '£' }[s.currency];
  return narrate(v, aggregate(facts, v), { money: n => (n < 0 ? '-' : '') + sym + k(Math.abs(n)), n: k }) + '\n\nOpen **Explore** to see this period charted and slice it further.';
}
export async function answer(q: string, m: Model, s: Settings, docs: DocumentRecord[], history: { role: 'user' | 'assistant'; content: string }[] = []): Promise<Answer> {
  const local = periodAnswer(q, docs, s);
  if (local) return { text: local, engine: 'built-in', sources: m.sources };
  return ask(q, m, s, history);
}

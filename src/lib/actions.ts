/**
 * From insight to action. For any insight (or campaign finding) this works out:
 *  - which area it belongs to and which team owns it (from Settings → Teams)
 *  - where exactly it went wrong, with the evidence from the joined data
 *  - a ready-to-send email, a meeting with an agenda, and follow-up tasks with due dates
 * Built from the data with templates; when Claude is available the email can be rewritten by AI.
 */
import type { Model } from './analytics';
import { money } from './analytics';
import type { ActionItem, Area, Settings, TeamContact } from './types';
import { DEFAULT_TEAMS } from './types';

export interface InsightLike { id: string; title: string; body: string; source: string; action?: string; metric?: string; value?: string; severity?: string }
export interface Playbook {
  area: Area; team: TeamContact; cc: TeamContact[]; areaLabel: string;
  whereWrong: string[]; evidence: string[]; asks: string[];
  email: { to: string; cc: string; subject: string; body: string };
  meeting: { title: string; attendees: string[]; start: Date; minutes: number; agenda: string[]; details: string };
  followUps: { title: string; teamId: string; dueDays: number; due: string }[];
  questions: string[];
  /** The one thing being asked for, and by when. */
  ask: string; due: string;
}
const AREA_LABEL: Record<Area, string> = { paid: 'Paid media performance', seo: 'Search & website', social: 'Organic social', tracking: 'Tracking & attribution', finance: 'Cash collection', accounts: 'Account health', leadership: 'Targets & planning' };

export function areaOf(i: InsightLike): Area {
  const t = (i.id + ' ' + i.title + ' ' + i.source).toLowerCase();
  if (/untagged|tagged|utm|not set|claim|tracking|recorded/.test(t)) return 'tracking';
  if (/churned|stopped ordering|hasn't ordered|ordered in|at-risk|churn/.test(t)) return 'accounts';
  if (/invoice|overdue|paying slower|owes|collect/.test(t)) return 'finance';
  if (/organic search|ranking|search console|google \/ organic|position|referral|seo/.test(t)) return 'seo';
  if (/social|reel|instagram post|linkedin post|facebook|organic linkedin|engage/.test(t)) return 'social';
  if (/forecast|target|on course/.test(t)) return 'leadership';
  return 'paid';
}

const teamFor = (teams: TeamContact[], area: Area) => teams.find(t => t.areas.includes(area)) ?? DEFAULT_TEAMS.find(t => t.areas.includes(area))!;
function nextBusinessDay(hour = 10) { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); d.setHours(hour, 0, 0, 0); return d; }
/** n days from now, moved to Monday when it lands on a weekend; local calendar date. */
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const nice = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export function playbook(i: InsightLike, m: Model, s: Settings, sender: string, owner?: TeamContact): Playbook {
  const $ = (n: number) => money(n, s.currency); const k = (n: number) => Math.round(n).toLocaleString('en-US');
  const area = areaOf(i); const teams = s.teams?.length ? s.teams : DEFAULT_TEAMS;
  const team = owner ?? teamFor(teams, area);
  const c = m.campaign, dm = m.data;
  const where: string[] = [], ev: string[] = [], asks: string[] = [], fu: { title: string; teamId: string; dueDays: number }[] = [], qs: string[] = [];
  let cc: TeamContact[] = []; let causal = false;
  ev.push(i.body);
  if (area === 'seo') {
    const why = c?.wrong.find(f => f.kind === 'Explained');
    const slipped = c?.search?.queries.filter(q => !q.brand && q.recentPosition - q.priorPosition > 1.5) ?? [];
    if (/referral/i.test(i.title)) { where.push('Only one referral source fell; no other channel moved at the same time, so the cause is on the linking site, not ours.', 'Likely the partner page changed, moved or dropped the link to us.'); asks.push('contact the partner and confirm the link is still live', 'check the referral landing pages for broken redirects'); causal = true; fu.push({ title: 'Confirm the partner link status', teamId: team.id, dueDays: 2 }); qs.push('Why did partner-blog / referral traffic drop?'); }
    else {
      if (why) { where.push(why.title.replace(/^Why: /, '') + '.', why.detail); causal = true; }
      if (slipped.length) where.push('Queries that lost the most ground: ' + slipped.slice(0, 4).map(q => `“${q.query}” ${q.priorPosition.toFixed(1)} → ${q.recentPosition.toFixed(1)}`).join(', ') + '.');
      if (c?.search?.clicksVsSessionsR) where.push(`GA4 organic sessions follow Search Console clicks (r = ${c.search.clicksVsSessionsR.toFixed(2)}), so tracking is not the cause.`);
      asks.push('check what changed on the affected pages in the last week (releases, titles, canonical tags, noindex, speed)', 'check whether a Google update hit these queries', 'share a recovery plan with dates');
      fu.push({ title: 'Audit the affected landing pages for recent changes', teamId: team.id, dueDays: 2 }, { title: 'Re-check non-brand positions in Search Console', teamId: team.id, dueDays: 7 }, { title: 'Report recovered organic sessions vs the 4-week baseline', teamId: team.id, dueDays: 14 });
      qs.push('Why did google / organic traffic drop?', 'Which search queries lost ranking?');
    }
  } else if (area === 'tracking') {
    const lost = dm.campaigns?.filter(x => x.clicks > 0 && x.tagged < 0.5) ?? [];
    for (const l of lost) where.push(`${l.campaign}: ${k(l.clicks)} ad clicks but only ${k(l.sessions)} sessions carry its campaign tag (${(l.tagged * 100).toFixed(0)}%).`);
    if (dm.untagged && /tag|utm|not set/i.test(i.title + i.id)) { where.unshift(`The utm_campaign parameter is missing or misspelled on the ${lost[0]?.platform ?? 'ad'} URLs: ${k(dm.untagged.sessions)} ${dm.untagged.source} sessions arrive as “(not set)”.`); causal = true; }
    if (c && c.blended.overclaim > 0.1) where.push(`Platforms report ${k(c.blended.platformConversions)} conversions; GA4 saw ${k(c.blended.gaPaidKeyEvents)} from paid traffic (+${(c.blended.overclaim * 100).toFixed(0)}%). Attribution windows and view-through conversions differ.`);
    asks.push('fix the utm_campaign tag on the affected ads today', 'agree which source counts conversions when comparing channels (GA4)', 'confirm the fix in GA4 Realtime');
    cc = [teamFor(teams, 'paid')];
    fu.push({ title: 'Fix UTM tags on the affected ads', teamId: team.id, dueDays: 1 }, { title: 'Verify tagged-click rate is above 85% in GA4', teamId: team.id, dueDays: 3 }, { title: 'Re-judge the campaign once tracking is fixed', teamId: teamFor(teams, 'paid').id, dueDays: 10 });
    qs.push('Which campaigns have a tracking gap?');
  } else if (area === 'paid') {
    const camps = [...(dm.campaigns ?? [])].filter(x => x.spend > 0).sort((a, b) => b.revenue / b.spend - a.revenue / a.spend);
    if (camps.length) { const b = camps[0], w = camps[camps.length - 1]; where.push(`Best: ${b.campaign} at ${(b.revenue / b.spend).toFixed(2)}× ROAS on ${$(b.spend)}. Weakest: ${w.campaign} at ${(w.revenue / w.spend).toFixed(2)}× on ${$(w.spend)}.`); asks.push(`move budget from ${w.campaign} toward ${b.campaign} in 20% steps`, 'report CPA after one week at the new budget'); }
    if (m.marketing && m.marketing.weekendCpa < m.marketing.weekdayCpa) where.push(`Weekend conversions cost ${$(m.marketing.weekendCpa)} vs ${$(m.marketing.weekdayCpa)} on weekdays, yet weekend spend is lower.`);
    if (c?.wrong.some(f => f.kind === 'Concentration')) where.push(c.wrong.find(f => f.kind === 'Concentration')!.title + '.');
    fu.push({ title: 'Rebalance budget toward the best-ROAS campaigns', teamId: team.id, dueDays: 3 }, { title: 'Review CPA and ROAS after the change', teamId: team.id, dueDays: 10 });
    qs.push('Which channel should get more budget next month?', 'Which campaigns have the best ROI?');
  } else if (area === 'social') {
    const sp = c?.social; if (sp) { for (const p of sp.byPlatform) where.push(`${p.platform}: ${p.posts} posts, ${(p.engRate * 100).toFixed(1)}% engagement, ${k(p.sessions)} site sessions converting at ${(p.convRate * 100).toFixed(1)}%, reach per post ${p.reachTrend >= 0 ? '+' : ''}${(p.reachTrend * 100).toFixed(0)}% over the year.`); if (sp.byType[0]) where.push(`Best format: ${sp.byType[0].platform} ${sp.byType[0].type} at ${(sp.byType[0].engRate * 100).toFixed(1)}% engagement.`); }
    asks.push('shift next month’s posting plan toward the formats and platforms that convert', 'pick the top 3 organic posts to boost with paid budget');
    cc = [teamFor(teams, 'paid')];
    fu.push({ title: 'Draft next month’s posting plan', teamId: team.id, dueDays: 5 }, { title: 'Boost the top 3 organic posts', teamId: teamFor(teams, 'paid').id, dueDays: 7 });
    qs.push('How are our organic posts doing?');
  } else if (area === 'finance') {
    const od = m.finance?.overdueList ?? []; for (const r of od.slice(0, 4)) where.push(`${r.client}: ${$(Number(r.amount))}, ${r.daysOutstanding} days late (${r.invoiceNumber}).`);
    if (m.finance?.dtp.length) where.push(`Average days to pay is now ${m.finance.dtp[m.finance.dtp.length - 1].days.toFixed(0)}.`);
    asks.push('send reminders today on every overdue invoice', 'escalate anything past 60 days to the account owner', 'confirm expected payment dates');
    cc = [teamFor(teams, 'accounts')];
    fu.push({ title: 'Send reminders on all overdue invoices', teamId: team.id, dueDays: 1 }, { title: 'Escalate invoices past 60 days', teamId: teamFor(teams, 'accounts').id, dueDays: 3 }, { title: 'Report cash collected vs overdue', teamId: team.id, dueDays: 14 });
    qs.push('Who owes us money?');
  } else if (area === 'accounts') {
    for (const x of (dm.customers360 ?? []).filter(x => x.flag !== 'ok')) where.push(`${x.crmName} (${x.segment}, ${x.status} in the CRM): ${$(x.overdue)} overdue, oldest ${x.oldestLate} days late, last order ${x.daysSinceOrder} days ago.`);
    if (m.customers) { const e = [...m.customers.segments].sort((a, b) => b.churnRate - a.churnRate)[0]; if (e) where.push(`${e.name} churn is ${(e.churnRate * 100).toFixed(0)}% against ${(m.customers.churnRate * 100).toFixed(0)}% overall.`); }
    asks.push('call each flagged account this week', 'collect the open balance and find out why orders stopped', 'log the outcome in the CRM');
    cc = [teamFor(teams, 'finance')];
    fu.push({ title: 'Call each flagged account', teamId: team.id, dueDays: 3 }, { title: 'Update CRM status and next order date', teamId: team.id, dueDays: 5 }, { title: 'Agree a payment plan where needed', teamId: teamFor(teams, 'finance').id, dueDays: 7 });
    qs.push('Which overdue clients are also at risk?', 'Which segment is churning most?');
  } else {
    if (m.forecast) where.push(`Next month is on course for ${$(m.forecast.next)} against a ${$(s.monthlyTarget)} target.`);
    if (c) where.push(c.summary);
    asks.push('agree which levers close the gap: budget, pipeline, pricing', 'name an owner for each lever');
    cc = [teamFor(teams, 'paid'), teamFor(teams, 'accounts')];
    fu.push({ title: 'Agree levers and owners to close the gap', teamId: team.id, dueDays: 3 });
    qs.push('Are we on track for next month?');
  }
  // lead with the line that is about the thing this insight names
  const GENERIC = new Set(['traffic', 'dropped', 'jumped', 'below', 'above', 'with', 'from', 'that', 'this', 'than', 'only', 'still', 'more', 'less', 'your', 'have', 'been', 'into']);
  const words = i.title.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length > 3 && !GENERIC.has(w));
  const overlap = (w: string) => { const l = w.toLowerCase(); return words.filter(x => l.includes(x)).length; };
  if (!causal && where.length > 1) { let best = 0; for (let n = 1; n < where.length; n++) if (overlap(where[n]) > overlap(where[best])) best = n; if (best > 0) where.unshift(...where.splice(best, 1)); }
  if (!where.length) where.push(i.body);
  for (let n = 0; n < where.length; n++) where[n] = where[n].charAt(0).toUpperCase() + where[n].slice(1);
  const personal = /^[A-Z][a-z]+( [A-Z][a-z]+)?$/.test(team.owner.trim()) && !/lead|director|head|manager|team/i.test(team.owner);
  const first = personal ? team.owner.split(' ')[0] : `${team.team} team`;
  const due = inDays(area === 'tracking' || area === 'finance' ? 2 : 5);
  const start = nextBusinessDay(10);
  const link = typeof location !== 'undefined' ? `${location.origin}/#insights` : '';
  const subject = `${i.severity === 'critical' ? '[Urgent] ' : ''}${i.title}`;
  // precise: the finding with its number, the cause in one line, one ask, one date
  // first sentence; a full stop after an abbreviation (Inc., Co., vs.) or before a lower-case word is not the end
  const sentence = (x: string) => { const re = /[.!?](?=\s+[A-Z“"(]|$)/g; let m: RegExpExecArray | null; while ((m = re.exec(x))) { const before = x.slice(0, m.index).split(/\s+/).pop() ?? ''; if (/^(inc|co|ltd|corp|llc|vs|no|approx|est|dr|mr|mrs|ms|st|e\.g|i\.e)$/i.test(before)) continue; return x.slice(0, m.index + 1).trim(); } return x.trim(); };
  const up = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  // the one supporting line: only when it adds something the title and first sentence do not already say
  const w0 = where[0] ?? ''; const dup = !w0 || w0 === i.body || i.title.toLowerCase().includes(w0.toLowerCase().slice(0, 28)) || w0.toLowerCase().startsWith(i.title.toLowerCase().slice(0, 28));
  const detail = dup || (!causal && overlap(w0) === 0) ? '' : w0.length <= 190 ? w0 : sentence(w0);
  const need = (i.action ?? asks[0] ?? 'review this and reply with a plan').replace(/[.\s]+$/, '');
  const body = [
    `Hi ${first},`, '',
    `${i.title.replace(/\.$/, '')}. ${sentence(i.body)}`, '',
    detail ? `${causal ? 'Cause' : 'Detail'}: ${detail}` : '',
    `Needed: ${up(need)}.`,
    `By: ${nice(due)}.`, '',
    link ? `Details: ${link}` : '', '', 'Thanks,', sender,
  ].filter((x, n, a) => !(x === '' && a[n - 1] === '')).join('\n');
  const attendees = [team, ...cc].map(t => t.email);
  const agenda = [
    `What happened (5 min): ${i.title}`,
    `Where it went wrong (10 min): ${where[0] ?? i.body}`,
    `Options and decision (10 min): ${asks[0] ?? 'agree the fix'}; name one owner and a date`,
    'Follow-ups and how we measure the fix (5 min): ' + fu.map(f => f.title.toLowerCase()).join('; '),
  ];
  return {
    area, team, cc, areaLabel: AREA_LABEL[area], whereWrong: where, evidence: ev, asks,
    email: { to: team.email, cc: cc.map(t => t.email).join(', '), subject, body },
    meeting: { title: `Fix: ${i.title}`, attendees, start, minutes: 30, agenda, details: ['Agenda', ...agenda.map((a, n) => `${n + 1}. ${a}`), '', 'Pre-read:', ...where.slice(0, 3).map(x => `- ${x}`), link ? `\nDashboard: ${link}` : ''].join('\n') },
    followUps: fu.map(f => ({ ...f, due: inDays(f.dueDays) })), questions: qs, ask: need, due,
  };
}

/* ── hand-off links: email clients, calendars ── */
const enc = encodeURIComponent;
export const mailtoUrl = (e: Playbook['email']) => `mailto:${e.to}?${e.cc ? `cc=${enc(e.cc)}&` : ''}subject=${enc(e.subject)}&body=${enc(e.body)}`;
export const gmailUrl = (e: Playbook['email']) => `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(e.to)}${e.cc ? `&cc=${enc(e.cc)}` : ''}&su=${enc(e.subject)}&body=${enc(e.body)}`;
export const outlookUrl = (e: Playbook['email']) => `https://outlook.office.com/mail/deeplink/compose?to=${enc(e.to)}${e.cc ? `&cc=${enc(e.cc)}` : ''}&subject=${enc(e.subject)}&body=${enc(e.body)}`;
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
export function gcalUrl(mt: Playbook['meeting']) { const end = new Date(mt.start.getTime() + mt.minutes * 60e3); return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${enc(mt.title)}&dates=${utc(mt.start)}/${utc(end)}&details=${enc(mt.details)}&add=${enc(mt.attendees.join(','))}`; }
export function outlookCalUrl(mt: Playbook['meeting']) { const end = new Date(mt.start.getTime() + mt.minutes * 60e3); return `https://outlook.office.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${enc(mt.title)}&startdt=${enc(mt.start.toISOString())}&enddt=${enc(end.toISOString())}&body=${enc(mt.details)}&to=${enc(mt.attendees.join(';'))}`; }
/** Where "Send" opens the draft, from Settings. */
export const sendUrl = (e: Playbook['email'], via: 'gmail' | 'outlook' | 'mail') => (via === 'gmail' ? gmailUrl(e) : via === 'outlook' ? outlookUrl(e) : mailtoUrl(e));
export const VIA_LABEL = { gmail: 'Gmail', outlook: 'Outlook', mail: 'your email app' } as const;
export function icsText(mt: Playbook['meeting'], organizer: string) {
  const end = new Date(mt.start.getTime() + mt.minutes * 60e3); const esc = (x: string) => x.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Executive Analytics//EN', 'METHOD:REQUEST', 'BEGIN:VEVENT', `UID:${Date.now()}@executive-analytics`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(mt.start)}`, `DTEND:${utc(end)}`, `SUMMARY:${esc(mt.title)}`, `DESCRIPTION:${esc(mt.details)}`, `ORGANIZER:mailto:${organizer}`, ...mt.attendees.map(a => `ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:${a}`), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

export const newAction = (p: Omit<ActionItem, 'id' | 'createdAt' | 'status'> & { status?: ActionItem['status'] }): ActionItem => ({ status: 'open', ...p, id: Math.random().toString(36).slice(2, 10), createdAt: new Date().toISOString() });

/** Insight-like objects for campaign findings, so they can be acted on the same way. */
export const fromFinding = (f: { kind: string; title: string; detail: string; sources: string[]; metric?: string }): InsightLike => ({ id: 'f-' + f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48), title: f.title.replace(/^Why: /, ''), body: f.detail, source: f.sources.join(' × '), metric: f.kind, value: f.metric, severity: /Unexpected|Tracking/.test(f.kind) ? 'warning' : 'info' });

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Mail, CalendarPlus, ListChecks, Copy, Download, Sparkles, ArrowRight, Users, Target, MessageSquareText, Check, ExternalLink } from 'lucide-react';
import { Modal } from './ui';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { useToast } from '../state/toast';
import { gcalUrl, gmailUrl, icsText, mailtoUrl, newAction, outlookUrl, playbook, type InsightLike } from '../lib/actions';
import { ask, availableEngine, type Engine } from '../lib/assistant';
import { saveFile } from '../lib/claude';
import type { View } from './Layout';
import { DEFAULT_TEAMS, type ActionItem } from '../lib/types';

interface Ctx { open(i: InsightLike): void; askAbout(q: string): void }
const C = createContext<Ctx>({ open: () => {}, askAbout: () => {} });
export const useActionPanel = () => useContext(C);
export const PENDING_Q = 'ea.pendingQuestion';

export function ActionProvider({ go, children }: { go: (v: View) => void; children: ReactNode }) {
  const [cur, setCur] = useState<InsightLike | null>(null);
  const askAbout = (q: string) => { try { sessionStorage.setItem(PENDING_Q, q); } catch { /* ignore */ } setCur(null); go('assistant'); };
  return <C.Provider value={{ open: setCur, askAbout }}>
    {children}
    {cur && <ActionPanel insight={cur} onClose={() => setCur(null)} go={v => { setCur(null); go(v); }} askAbout={askAbout} />}
  </C.Provider>;
}

const fmtLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);

function ActionPanel({ insight, onClose, go, askAbout }: { insight: InsightLike; onClose: () => void; go: (v: View) => void; askAbout: (q: string) => void }) {
  const { model, settings, setSettings } = useData();
  const { user } = useAuth();
  const toast = useToast();
  const sender = user?.fullName ?? 'Me';
  const pb = useMemo(() => playbook(insight, model, settings, sender), [insight, model, settings, sender]);
  const teams = settings.teams?.length ? settings.teams : DEFAULT_TEAMS;
  const [tab, setTab] = useState<'email' | 'meeting' | 'tasks'>('email');
  const [teamId, setTeamId] = useState(pb.team.id);
  const team = teams.find(t => t.id === teamId) ?? pb.team;
  const [to, setTo] = useState(pb.email.to), [cc, setCc] = useState(pb.email.cc), [subject, setSubject] = useState(pb.email.subject), [body, setBody] = useState(pb.email.body);
  const [mTitle, setMTitle] = useState(pb.meeting.title), [when, setWhen] = useState(fmtLocal(pb.meeting.start)), [mins, setMins] = useState(30), [people, setPeople] = useState(pb.meeting.attendees.join(', ')), [agenda, setAgenda] = useState(pb.meeting.agenda.map((a, n) => `${n + 1}. ${a}`).join('\n'));
  const [picked, setPicked] = useState<boolean[]>(() => pb.followUps.map(() => true));
  const [engine, setEngine] = useState<Engine>('built-in'); const [busy, setBusy] = useState(false);
  useEffect(() => { availableEngine().then(setEngine); }, []);
  useEffect(() => { // switching owner re-addresses the email and invite
    const old = pb.team.email; setTo(team.email); setBody(b => b.replace(/^Hi [^,\n]+,/, /lead|director|head|manager|team/i.test(team.owner) ? `Hi ${team.team} team,` : `Hi ${team.owner.split(' ')[0]},`)); setPeople(p => p.split(',').map(x => x.trim()).map(x => (x === old ? team.email : x)).join(', ')); // eslint-disable-line
  }, [teamId]); // eslint-disable-line react-hooks/exhaustive-deps

  const log = (a: Omit<ActionItem, 'id' | 'createdAt' | 'status' | 'insightId' | 'insightTitle'> & { status?: ActionItem['status'] }) => {
    const item = newAction({ insightId: insight.id, insightTitle: insight.title, ...a });
    setSettings({ actions: [item, ...(settings.actions ?? [])] });
    return item;
  };
  const email = { to, cc, subject, body };
  const meeting = { title: mTitle, start: new Date(when), minutes: mins, attendees: people.split(',').map(x => x.trim()).filter(Boolean), agenda: agenda.split('\n'), details: `${agenda}\n\nWhere it went wrong:\n${pb.whereWrong.slice(0, 3).map(x => '- ' + x).join('\n')}${typeof location !== 'undefined' ? `\n\nDashboard: ${location.origin}/#insights` : ''}` };
  const sendVia = (url: string, label: string) => { window.open(url, '_blank', 'noopener'); log({ kind: 'email', title: `Email ${team.team}: ${subject}`, teamId: team.id, status: 'in-progress', note: `Opened in ${label}` }); toast(`Email opened in ${label} and logged in Actions.`); };
  const improve = async () => { setBusy(true); try { const a = await ask(`Rewrite this email to the ${team.team} team so it is clear, specific and under 180 words. Keep the numbers. Return only the email body.\n\nInsight: ${insight.title}. ${insight.body}\nWhere it went wrong: ${pb.whereWrong.join(' ')}\nAsks: ${pb.asks.join('; ')}\n\nDraft:\n${body}`, model, settings, []); if (a.engine !== 'built-in' && a.text) setBody(a.text.trim()); else toast('AI is not connected here; the draft is built from your data.', 'info'); } finally { setBusy(false); } };
  const copy = async (t: string, what: string) => { try { await navigator.clipboard.writeText(t); toast(`${what} copied.`); } catch { toast('Copy failed: select the text and copy it.', 'error'); } };

  const sev = insight.severity === 'critical' ? 'chip-bad' : insight.severity === 'warning' ? 'chip-warn' : 'chip-info';
  return <Modal title="Take action" onClose={onClose} width={1040}>
    <div className="grid gap-5" id="action-panel">
      <div className="grid gap-1.5">
        <div className="flex items-center gap-1.5 flex-wrap"><span className={`chip ${sev}`}>{insight.severity ?? 'insight'}</span><span className="chip">{pb.areaLabel}</span><span className="chip">{insight.source}</span>{insight.value && <span className="chip chip-accent">{insight.metric}: {insight.value}</span>}</div>
        <h3 className="text-[19px] font-semibold leading-snug">{insight.title}</h3>
      </div>
      <div className="grid lg:grid-cols-[0.9fr_1.4fr] gap-5 items-start">
        <aside className="grid gap-4">
          <section className="rounded-xl border border-bad/25 bg-bad-soft/25 p-4 grid gap-2" id="where-wrong">
            <p className="eyebrow flex items-center gap-1.5"><Target size={12} /> Where it went wrong</p>
            <ul className="grid gap-1.5 text-[13px]">{pb.whereWrong.slice(0, 5).map(w => <li key={w} className="flex gap-2"><span className="text-bad mt-0.5">•</span><span>{w}</span></li>)}</ul>
          </section>
          <section className="rounded-xl border border-line p-4 grid gap-2">
            <p className="eyebrow flex items-center gap-1.5"><Users size={12} /> Who owns it</p>
            <select className="input" value={teamId} onChange={e => setTeamId(e.target.value)} aria-label="Owner team" id="owner-team">{teams.map(t => <option key={t.id} value={t.id}>{t.team} · {t.owner}</option>)}</select>
            <p className="text-[12.5px] text-muted">{team.email}{pb.cc.length ? ` · cc ${pb.cc.map(c => c.team).join(', ')}` : ''}</p>
            <p className="text-[12px] text-faint">Change teams and emails in Settings → Teams.</p>
          </section>
          <section className="rounded-xl border border-line p-4 grid gap-2">
            <p className="eyebrow flex items-center gap-1.5"><MessageSquareText size={12} /> Not sure? Ask</p>
            <div className="flex flex-wrap gap-1.5">{[...pb.questions, `What should ${team.team} do about "${insight.title}"?`].slice(0, 3).map(q => <button key={q} className="chip !h-auto !py-1 !text-left hover:!bg-accent-soft" onClick={() => askAbout(q)}>{q}</button>)}</div>
          </section>
        </aside>
        <section className="grid gap-3 min-w-0">
          <div className="seg" role="tablist">{([['email', 'Email the team', Mail], ['meeting', 'Set up a meeting', CalendarPlus], ['tasks', 'Follow-ups', ListChecks]] as const).map(([k, l, I]) => <button key={k} role="tab" aria-pressed={tab === k} onClick={() => setTab(k)} id={`tab-${k}`}><span className="inline-flex items-center gap-1.5"><I size={13} /> {l}</span></button>)}</div>
          {tab === 'email' && <div className="grid gap-2.5">
            <div className="grid sm:grid-cols-2 gap-2"><label className="grid gap-1 text-[12px] text-muted">To<input className="input" value={to} onChange={e => setTo(e.target.value)} id="em-to" /></label><label className="grid gap-1 text-[12px] text-muted">Cc<input className="input" value={cc} onChange={e => setCc(e.target.value)} /></label></div>
            <label className="grid gap-1 text-[12px] text-muted">Subject<input className="input" value={subject} onChange={e => setSubject(e.target.value)} id="em-subject" /></label>
            <textarea className="input !h-auto py-2 font-[inherit] text-[13px] leading-relaxed" rows={14} value={body} onChange={e => setBody(e.target.value)} id="em-body" aria-label="Email body" />
            <div className="flex gap-2 flex-wrap">
              <button className="btn btn-primary" onClick={() => sendVia(gmailUrl(email), 'Gmail')} id="send-gmail"><Mail size={14} /> Open in Gmail</button>
              <button className="btn" onClick={() => sendVia(outlookUrl(email), 'Outlook')}><ExternalLink size={14} /> Outlook</button>
              <button className="btn" onClick={() => sendVia(mailtoUrl(email), 'your email app')}>Email app</button>
              <button className="btn btn-ghost" onClick={() => copy(`To: ${to}\nCc: ${cc}\nSubject: ${subject}\n\n${body}`, 'Email')}><Copy size={14} /> Copy</button>
              {engine !== 'built-in' && <button className="btn btn-ghost" disabled={busy} onClick={improve}><Sparkles size={14} /> {busy ? 'Rewriting…' : 'Improve with AI'}</button>}
            </div>
            <p className="text-[11.5px] text-faint">{engine === 'built-in' ? 'Drafted from your data. Connect AI (see README) to rewrite drafts with Claude.' : 'Drafted from your data; Claude can rewrite it.'} Nothing is sent until you press send in your email app.</p>
          </div>}
          {tab === 'meeting' && <div className="grid gap-2.5">
            <label className="grid gap-1 text-[12px] text-muted">Title<input className="input" value={mTitle} onChange={e => setMTitle(e.target.value)} /></label>
            <div className="grid sm:grid-cols-[1fr_140px] gap-2"><label className="grid gap-1 text-[12px] text-muted">When<input type="datetime-local" className="input" value={when} onChange={e => setWhen(e.target.value)} id="mt-when" /></label><label className="grid gap-1 text-[12px] text-muted">Length<select className="input" value={mins} onChange={e => setMins(+e.target.value)}>{[15, 30, 45, 60].map(x => <option key={x} value={x}>{x} min</option>)}</select></label></div>
            <label className="grid gap-1 text-[12px] text-muted">Attendees<input className="input" value={people} onChange={e => setPeople(e.target.value)} /></label>
            <label className="grid gap-1 text-[12px] text-muted">Agenda<textarea className="input !h-auto py-2 text-[13px] leading-relaxed" rows={6} value={agenda} onChange={e => setAgenda(e.target.value)} id="mt-agenda" /></label>
            <div className="flex gap-2 flex-wrap">
              <button className="btn btn-primary" id="add-gcal" onClick={() => { window.open(gcalUrl(meeting), '_blank', 'noopener'); log({ kind: 'meeting', title: `Meeting: ${mTitle}`, teamId: team.id, due: when.slice(0, 10), status: 'open', note: `${mins} min · ${meeting.attendees.join(', ')}` }); toast('Meeting opened in Google Calendar and logged in Actions.'); }}><CalendarPlus size={14} /> Add to Google Calendar</button>
              <button className="btn" onClick={() => { saveFile('meeting.ics', new Blob([icsText(meeting, user?.email ?? 'me@example.com')], { type: 'text/calendar' })); log({ kind: 'meeting', title: `Meeting: ${mTitle}`, teamId: team.id, due: when.slice(0, 10), status: 'open', note: 'Invite downloaded (.ics)' }); toast('Invite downloaded and logged in Actions.'); }}><Download size={14} /> Invite (.ics)</button>
              <button className="btn btn-ghost" onClick={() => copy(meeting.details, 'Agenda')}><Copy size={14} /> Copy agenda</button>
            </div>
          </div>}
          {tab === 'tasks' && <div className="grid gap-2.5">
            <p className="text-[13px] text-muted">What needs to happen after the meeting. Each becomes a tracked action with an owner and a due date.</p>
            <ul className="grid gap-2">{pb.followUps.map((f, n) => { const t = teams.find(x => x.id === f.teamId) ?? team; const due = new Date(Date.now() + f.dueDays * 864e5).toISOString().slice(0, 10);
              return <li key={f.title}><label className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5 cursor-pointer hover:bg-sunken">
                <input type="checkbox" checked={picked[n]} onChange={e => setPicked(p => p.map((x, i) => (i === n ? e.target.checked : x)))} className="w-4 h-4 accent-[var(--accent)]" />
                <span className="flex-1"><span className="font-medium text-[13.5px]">{f.title}</span><span className="block text-[12px] text-muted">{t.team} · due {new Date(due + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span></span>
              </label></li>; })}</ul>
            <div className="flex gap-2"><button className="btn btn-primary" id="add-tasks" disabled={!picked.some(Boolean)} onClick={() => { const items = pb.followUps.filter((_, n) => picked[n]).map(f => newAction({ insightId: insight.id, insightTitle: insight.title, kind: 'task', title: f.title, teamId: f.teamId, due: new Date(Date.now() + f.dueDays * 864e5).toISOString().slice(0, 10) })); setSettings({ actions: [...items, ...(settings.actions ?? [])] }); toast(`${items.length} follow-up${items.length > 1 ? 's' : ''} added to Actions.`); }}><Check size={14} /> Add {picked.filter(Boolean).length} to Actions</button>
              <button className="btn btn-ghost" onClick={() => go('actions')}>Open Actions <ArrowRight size={14} /></button></div>
          </div>}
        </section>
      </div>
    </div>
  </Modal>;
}

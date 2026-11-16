import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { Mail, CalendarPlus, CheckSquare, Send, Check, Pencil, Sparkles, Target, Calculator, ArrowRight } from 'lucide-react';
import { Modal } from './ui';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { useToast } from '../state/toast';
import { gcalUrl, icsText, newAction, nice, outlookCalUrl, playbook, sendUrl, VIA_LABEL, type InsightLike, type Playbook } from '../lib/actions';
import { rewrite } from '../lib/assistant';
import { llmReady } from '../lib/llm';
import { saveFile } from '../lib/claude';
import type { View } from './Layout';
import { DEFAULT_TEAMS, type ActionItem } from '../lib/types';

type Tab = 'message' | 'meeting';
interface Ctx { open(i: InsightLike, tab?: Tab): void; send(i: InsightLike): void; askAbout(q: string): void }
const C = createContext<Ctx>({ open: () => {}, send: () => {}, askAbout: () => {} });
export const useActionPanel = () => useContext(C);
export const PENDING_Q = 'ea.pendingQuestion';

export function ActionProvider({ go, children }: { go: (v: View) => void; children: ReactNode }) {
  const { model, settings, setSettings } = useData(); const { user } = useAuth(); const toast = useToast();
  const [cur, setCur] = useState<{ i: InsightLike; tab: Tab } | null>(null);
  const askAbout = (q: string) => { try { sessionStorage.setItem(PENDING_Q, q); } catch { /* ignore */ } setCur(null); go('assistant'); };
  /** One click from an insight: open the drafted message where the user sends mail, and log it. */
  const send = (i: InsightLike) => {
    const pb = playbook(i, model, settings, user?.fullName ?? 'Me'); const via = settings.sendVia ?? 'gmail';
    window.open(sendUrl(pb.email, via), via === 'mail' ? '_self' : '_blank', 'noopener');
    setSettings({ actions: [newAction({ insightId: i.id, insightTitle: i.title, kind: 'email', title: `Message ${pb.team.team}: ${pb.ask}`, teamId: pb.team.id, due: pb.due, status: 'in-progress', note: `Opened in ${VIA_LABEL[via]}` }), ...(settings.actions ?? [])] });
    toast(`Message to ${pb.team.team} opened in ${VIA_LABEL[via]}. Press send there. Logged in Actions.`);
  };
  return <C.Provider value={{ open: (i, tab = 'message') => setCur({ i, tab }), send, askAbout }}>
    {children}
    {cur && <ActionPanel key={cur.i.id + cur.tab} insight={cur.i} first={cur.tab} onClose={() => setCur(null)} go={v => { setCur(null); go(v); }} />}
  </C.Provider>;
}

const fmtLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
const whenText = (d: Date) => `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;

function Step({ icon, label, sub, done, children, id }: { icon: ReactNode; label: ReactNode; sub?: ReactNode; done?: boolean; children: ReactNode; id?: string }) {
  return <li className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 ${done ? 'border-good/40 bg-good-soft/30' : 'border-line'}`} id={id}>
    <span className={`w-8 h-8 rounded-lg grid place-items-center shrink-0 ${done ? 'bg-good text-white' : 'bg-sunken text-muted'}`}>{done ? <Check size={16} /> : icon}</span>
    <span className="flex-1 min-w-0"><span className="block font-medium text-[13.5px] leading-snug">{label}</span>{sub && <span className="block text-[12px] text-muted truncate">{sub}</span>}</span>
    {children}
  </li>;
}

function ActionPanel({ insight, first, onClose, go }: { insight: InsightLike & { calc?: string; confidence?: string }; first: Tab; onClose: () => void; go: (v: View) => void }) {
  const { model, settings, setSettings } = useData(); const { user } = useAuth(); const toast = useToast();
  const teams = settings.teams?.length ? settings.teams : DEFAULT_TEAMS; const via = settings.sendVia ?? 'gmail';
  const base = useMemo(() => playbook(insight, model, settings, user?.fullName ?? 'Me'), [insight, model, settings, user]);
  const [teamId, setTeamId] = useState(base.team.id);
  const team = teams.find(t => t.id === teamId) ?? base.team;
  const pb: Playbook = useMemo(() => (teamId === base.team.id ? base : playbook(insight, model, settings, user?.fullName ?? 'Me', team)), [teamId, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null);
  const email = { ...pb.email, ...(draft ?? {}) };
  const [when, setWhen] = useState(fmtLocal(base.meeting.start));
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const mark = (k: string) => setDone(d => ({ ...d, [k]: true }));
  const log = (items: ActionItem[]) => setSettings({ actions: [...items, ...(settings.actions ?? [])] });
  const mk = (a: Omit<ActionItem, 'id' | 'createdAt' | 'status' | 'insightId' | 'insightTitle'> & { status?: ActionItem['status'] }) => newAction({ insightId: insight.id, insightTitle: insight.title, ...a });

  const sendMsg = () => { window.open(sendUrl(email, via), via === 'mail' ? '_self' : '_blank', 'noopener'); log([mk({ kind: 'email', title: `Message ${team.team}: ${pb.ask}`, teamId: team.id, due: pb.due, status: 'in-progress', note: `Opened in ${VIA_LABEL[via]}` })]); mark('msg'); toast(`Opened in ${VIA_LABEL[via]}. Press send there.`); };
  const meeting = { ...pb.meeting, start: new Date(when) };
  const addMeeting = () => {
    if (via === 'gmail') window.open(gcalUrl(meeting), '_blank', 'noopener'); else if (via === 'outlook') window.open(outlookCalUrl(meeting), '_blank', 'noopener'); else saveFile('meeting.ics', new Blob([icsText(meeting, user?.email ?? 'me@example.com')], { type: 'text/calendar' }));
    log([mk({ kind: 'meeting', title: `Call with ${team.team}: ${insight.title}`, teamId: team.id, due: when.slice(0, 10), note: `30 min · ${meeting.attendees.join(', ')}` })]); mark('meet'); toast(via === 'mail' ? 'Invite downloaded. Open it to send.' : 'Meeting opened in your calendar. Press save there.');
  };
  const track = (n: number) => { const f = pb.followUps[n]; log([mk({ kind: 'task', title: f.title, teamId: f.teamId, due: f.due })]); mark('t' + n); };
  const trackAll = () => { const left = pb.followUps.map((f, n) => ({ f, n })).filter(x => !done['t' + x.n]); log(left.map(x => mk({ kind: 'task', title: x.f.title, teamId: x.f.teamId, due: x.f.due }))); setDone(d => ({ ...d, ...Object.fromEntries(left.map(x => ['t' + x.n, true])) })); toast(`${left.length} follow-up${left.length > 1 ? 's' : ''} tracked in Actions.`); };
  const improve = async () => { setBusy(true); const t = await rewrite(`Rewrite this message to the ${team.team} team. Under 90 words, plain, specific. Keep every number and the deadline.\n\n${email.body}`); setBusy(false); if (t) setDraft({ subject: email.subject, body: t.trim() }); else toast('The AI model did not answer; the draft is unchanged.', 'error'); };

  const sev = insight.severity === 'critical' ? 'chip-bad' : insight.severity === 'warning' ? 'chip-warn' : 'chip-info';
  const order: Tab[] = first === 'meeting' ? ['meeting', 'message'] : ['message', 'meeting'];
  const rows: Record<Tab, ReactNode> = {
    message: <Step key="m" id="step-message" icon={<Mail size={16} />} done={done.msg} label={<>Message {team.team}: {pb.ask} <span className="text-muted font-normal">by {nice(pb.due)}</span></>} sub={`${email.to} · ${email.subject}`}>
      <button className="btn btn-ghost !h-8 !px-2" onClick={() => setEdit(e => !e)} aria-label="Read or edit the message" title="Read or edit" id="edit-message"><Pencil size={14} /></button>
      <button className="btn btn-primary !h-8" onClick={sendMsg} id="send-message"><Send size={14} /> Send</button>
    </Step>,
    meeting: <Step key="c" id="step-meeting" icon={<CalendarPlus size={16} />} done={done.meet} label={<>30-minute call with {team.team}</>} sub={whenText(new Date(when))}>
      <input type="datetime-local" className="input !h-8 !w-auto text-[12px] hidden sm:block" value={when} onChange={e => setWhen(e.target.value)} aria-label="Meeting time" id="mt-when" />
      <button className="btn btn-primary !h-8" onClick={addMeeting} id="add-meeting"><CalendarPlus size={14} /> Schedule</button>
    </Step>,
  };
  return <Modal title="Act on this" onClose={onClose} width={680}>
    <div className="grid gap-4" id="action-panel">
      <div className="grid gap-1.5">
        <div className="flex items-center gap-1.5 flex-wrap"><span className={`chip ${sev}`}>{insight.severity ?? 'insight'}</span>{insight.value && <span className="chip chip-accent">{insight.metric}: {insight.value}</span>}{insight.confidence && <span className="chip">{insight.confidence} confidence</span>}</div>
        <h3 className="text-[18px] font-semibold leading-snug">{insight.title}</h3>
        <p className="text-[13px] text-muted flex gap-2" id="where-wrong"><Target size={14} className="shrink-0 mt-0.5 text-bad" /><span>{pb.whereWrong[0]}</span></p>
        {insight.calc && <p className="text-[12px] text-faint flex gap-2"><Calculator size={13} className="shrink-0 mt-0.5" /><span>{insight.calc}</span></p>}
      </div>
      <label className="flex items-center gap-2 text-[12.5px] text-muted">Owner<select className="input !h-8 !w-auto text-[12.5px]" value={teamId} onChange={e => { setTeamId(e.target.value); setDraft(null); }} aria-label="Owner team" id="owner-team">{teams.map(t => <option key={t.id} value={t.id}>{t.team} · {t.email}</option>)}</select></label>
      <ul className="grid gap-2">
        {rows[order[0]]}
        {edit && <li className="grid gap-2 rounded-xl border border-line p-3 -mt-1" id="message-editor">
          <input className="input" value={email.subject} onChange={e => setDraft({ subject: e.target.value, body: email.body })} aria-label="Subject" id="em-subject" />
          <textarea className="input !h-auto py-2 font-[inherit] text-[13px] leading-relaxed" rows={9} value={email.body} onChange={e => setDraft({ subject: email.subject, body: e.target.value })} id="em-body" aria-label="Message" />
          {llmReady() && <button className="btn btn-ghost justify-self-start !h-8 text-[12.5px]" disabled={busy} onClick={improve}><Sparkles size={14} /> {busy ? 'Rewriting…' : 'Rewrite with AI'}</button>}
        </li>}
        {rows[order[1]]}
        {pb.followUps.map((f, n) => <Step key={f.title} id={`step-task-${n}`} icon={<CheckSquare size={16} />} done={done['t' + n]} label={f.title} sub={`${teams.find(t => t.id === f.teamId)?.team ?? team.team} · due ${nice(f.due)}`}>
          <button className="btn !h-8" disabled={done['t' + n]} onClick={() => track(n)}>{done['t' + n] ? 'Tracked' : 'Track'}</button>
        </Step>)}
      </ul>
      <div className="flex items-center gap-2 flex-wrap">
        {pb.followUps.length > 1 && <button className="btn !h-8" id="track-all" disabled={pb.followUps.every((_, n) => done['t' + n])} onClick={trackAll}><Check size={14} /> Track all follow-ups</button>}
        <button className="btn btn-ghost !h-8" onClick={() => go('actions')}>Open Actions <ArrowRight size={14} /></button>
        <span className="text-[11.5px] text-faint basis-full">Send opens {VIA_LABEL[via]} with the message filled in; nothing goes out until you press send there. Change in Settings.</span>
      </div>
    </div>
  </Modal>;
}

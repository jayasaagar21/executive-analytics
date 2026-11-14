import { useState } from 'react';
import { ListTodo, Mail, CalendarPlus, CheckSquare, Download, Trash2, ArrowRight } from 'lucide-react';
import { Empty, PageHead, ConfirmButton } from '../components/ui';
import { useData } from '../state/data';
import { saveFile } from '../lib/claude';
import { DEFAULT_TEAMS, type ActionItem } from '../lib/types';
import type { View } from '../components/Layout';

const KIND = { email: Mail, meeting: CalendarPlus, task: CheckSquare };
const STATUS: [ActionItem['status'], string][] = [['open', 'To do'], ['in-progress', 'In progress'], ['done', 'Done']];

export function Actions({ go }: { go: (v: View) => void }) {
  const { settings, setSettings } = useData();
  const actions = settings.actions ?? []; const teams = settings.teams?.length ? settings.teams : DEFAULT_TEAMS;
  const [team, setTeam] = useState('all'); const [show, setShow] = useState<'active' | 'all' | 'done'>('active');
  const list = actions.filter(a => (team === 'all' || a.teamId === team) && (show === 'all' || (show === 'done' ? a.status === 'done' : a.status !== 'done')));
  const update = (id: string, p: Partial<ActionItem>) => setSettings({ actions: actions.map(a => (a.id === id ? { ...a, ...p } : a)) });
  const today = new Date().toISOString().slice(0, 10);
  const counts = { open: actions.filter(a => a.status === 'open').length, prog: actions.filter(a => a.status === 'in-progress').length, done: actions.filter(a => a.status === 'done').length, late: actions.filter(a => a.status !== 'done' && a.due && a.due < today).length };
  const exportCsv = () => saveFile('actions.csv', new Blob([[['Status', 'Type', 'Action', 'Team', 'Due', 'From insight', 'Created', 'Note'], ...actions.map(a => [a.status, a.kind, a.title, teams.find(t => t.id === a.teamId)?.team ?? a.teamId, a.due ?? '', a.insightTitle, a.createdAt.slice(0, 10), a.note ?? ''])].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }));
  const head = <PageHead eyebrow="Actions" title="From insight to done" sub="Every email, meeting and follow-up started from an insight, with its owner and due date. Mark progress here; the sidebar shows what's still open."
    right={<div className="flex gap-2 flex-wrap"><span className="chip">{counts.open} to do</span><span className="chip chip-info">{counts.prog} in progress</span>{counts.late > 0 && <span className="chip chip-bad">{counts.late} overdue</span>}<span className="chip chip-good">{counts.done} done</span>{actions.length > 0 && <button className="btn !h-8" onClick={exportCsv}><Download size={14} /> Export</button>}</div>} />;
  if (!actions.length) return <>{head}<div className="card"><Empty icon={<ListTodo size={20} />} title="No actions yet" body="Open an insight and choose Take action: email the owner, set up a meeting, or add follow-ups. They are tracked here." action={<button className="btn btn-primary" onClick={() => go('insights')}>Go to insights <ArrowRight size={14} /></button>} /></div></>;
  return <>
    {head}
    <div className="flex gap-3 flex-wrap items-center">
      <div className="seg" role="group" aria-label="Show">{([['active', 'Open'], ['done', 'Done'], ['all', 'All']] as const).map(([k, l]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>
      <select className="input !w-auto !h-9" value={team} onChange={e => setTeam(e.target.value)} aria-label="Team"><option value="all">All teams</option>{teams.map(t => <option key={t.id} value={t.id}>{t.team}</option>)}</select>
    </div>
    <section className="card !p-0 overflow-hidden" id="actions-list">
      {list.length === 0 ? <Empty icon={<ListTodo size={18} />} title="Nothing here" body="No actions match these filters." /> :
        <ul className="divide-y divide-line">{list.map(a => { const I = KIND[a.kind]; const t = teams.find(x => x.id === a.teamId); const late = a.status !== 'done' && a.due && a.due < today;
          return <li key={a.id} className={`flex items-start gap-3.5 px-5 py-3.5 ${a.status === 'done' ? 'opacity-60' : ''}`}>
            <span className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${a.kind === 'email' ? 'bg-info-soft text-info' : a.kind === 'meeting' ? 'bg-accent-soft text-accent' : 'bg-warn-soft text-warn'}`}><I size={17} /></span>
            <div className="flex-1 min-w-0 grid gap-0.5">
              <p className={`font-medium text-[14px] ${a.status === 'done' ? 'line-through' : ''}`}>{a.title}</p>
              <p className="text-[12.5px] text-muted">{t?.team ?? a.teamId}{a.due ? <> · due <span className={late ? 'text-bad font-semibold' : ''}>{new Date(a.due + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{late ? ' (late)' : ''}</span></> : ''}{a.note ? ` · ${a.note}` : ''}</p>
              <p className="text-[12px] text-faint truncate">From: {a.insightTitle}</p>
            </div>
            <select className="input !w-auto !h-8 text-[12.5px]" value={a.status} onChange={e => update(a.id, { status: e.target.value as ActionItem['status'] })} aria-label={`Status of ${a.title}`}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input type="date" className="input !w-auto !h-8 text-[12.5px]" value={a.due ?? ''} onChange={e => update(a.id, { due: e.target.value })} aria-label={`Due date of ${a.title}`} />
            <ConfirmButton className="btn btn-ghost btn-danger !h-8 !px-2" confirmLabel="Remove?" onConfirm={() => setSettings({ actions: actions.filter(x => x.id !== a.id) })}><Trash2 size={14} /></ConfirmButton>
          </li>; })}</ul>}
    </section>
  </>;
}

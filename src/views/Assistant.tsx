import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, FileText, Sparkles, Trash2, Cpu } from 'lucide-react';
import { PageHead } from '../components/ui';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { buildModel } from '../lib/analytics';
import { ask, availableEngine, suggestions, type Engine } from '../lib/assistant';
import { NoData } from './Dashboard';
import { MicButton, SpeakToggle, useSpeakReplies } from '../components/Voice';
import { brief, speak } from '../lib/voice';
import { llmLabel } from '../lib/llm';
import { useActionPanel, PENDING_Q } from '../components/ActionPanel';
import { areaOf } from '../lib/actions';
import type { Insight } from '../lib/analytics';
import { aggregate, buildFacts, narrate, parseAsk } from '../lib/explore';
import { useFmt } from '../components/ui';
import { Zap } from 'lucide-react';

/** Insights the question is about, so the answer can offer the matching actions. */
function related(q: string, insights: Insight[]): Insight[] {
  const t = q.toLowerCase();
  if (!/(drop|fall|organic|seo|search|rank|referral|track|utm|tag|claim|budget|channel|campaign|roas|roi|spend|display|social|post|reel|invoice|owe|overdue|cash|pay|churn|risk|client|account|target|forecast|wrong|problem|fix|action|do next|should|this week|to.?do|priorit)/.test(t)) return [];
  if (/(wrong|problem|fix|action|do next|went|should|this week|to.?do|priorit)/.test(t)) return insights.filter(i => i.severity === 'critical' || i.severity === 'warning').slice(0, 3);
  const area = areaOf({ id: '', title: q, body: '', source: '' });
  return insights.filter(i => areaOf(i) === area).slice(0, 2);
}

interface Msg { role: 'user' | 'assistant'; content: string; sources?: string[]; engine?: Engine; q?: string }

/** Minimal markdown: paragraphs, "- " bullets, numbered lines, **bold**, *italic*. */
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, i) => p.startsWith('**') ? <strong key={i} className="font-semibold">{p.slice(2, -2)}</strong> : p.startsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>);
}
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []; let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={blocks.length}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>); list = []; } };
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    if (/^([-•*]|\d+\.)\s+/.test(l)) { list.push(l.replace(/^([-•*]|\d+\.)\s+/, '')); continue; }
    flush(); if (l) blocks.push(<p key={blocks.length}>{inline(l.replace(/^#+\s*/, ''))}</p>);
  }
  flush();
  return <div className="md">{blocks}</div>;
}

export function Assistant({ onUpload }: { onUpload: () => void }) {
  const { visibleDocs, settings, model: dash } = useData();
  const { user } = useAuth();
  const model = useMemo(() => buildModel(visibleDocs.filter(d => d.includeInAssistant).map(d => ({ ...d, includeInDashboard: true })), settings), [visibleDocs, settings]);
  const key = 'ea.chat.' + user!.id;
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } });
  const [input, setInput] = useState(''); const [busy, setBusy] = useState(false); const [engine, setEngine] = useState<Engine>('built-in');
  const end = useRef<HTMLDivElement>(null);
  const [speakOn, setSpeakOn] = useSpeakReplies();
  const fmt = useFmt();
  const facts = useMemo(() => buildFacts(visibleDocs.filter(d => d.includeInAssistant)), [visibleDocs]);
  /** "What happened during the week of Nov 2?" → answered from the same engine as Explore. */
  const periodAnswer = (q: string): string | null => {
    if (!facts.daily.length || /(should|what to do|action|priorit|who owes|wrong|went well)/i.test(q) || !/(week of|during|between|from .+ to|last \d+ (day|week|month|hour)|yesterday|today|last week|this week|last month|this month|hourly|in (january|february|march|april|may|june|july|august|september|october|november|december))/i.test(q)) return null;
    const p = parseAsk(q, { asOf: facts.to, from: facts.from, hourFrom: facts.hourFrom, campaigns: facts.campaigns }); const v0 = p.view;
    if (!v0.from || !v0.to) return null;
    const v = { grain: v0.grain ?? 'day', from: v0.from, to: v0.to, groups: v0.groups ?? [], campaign: v0.campaign ?? null, metric: v0.metric ?? 'sessions', breakdown: 'group' as const };
    return narrate(v, aggregate(facts, v), { money: fmt.moneyC, n: fmt.nC }) + '\n\nOpen **Explore** to see this period charted and slice it further.';
  };
  const ap = useActionPanel();
  useEffect(() => { availableEngine().then(setEngine); }, []);
  useEffect(() => { let p: string | null = null; try { p = sessionStorage.getItem(PENDING_Q); sessionStorage.removeItem(PENDING_Q); } catch { /* ignore */ } if (p) send(p); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(msgs.slice(-40))); } catch { /* ignore */ } end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, key]);

  const send = async (text?: string) => {
    const q = (text ?? input).trim(); if (!q || busy) return;
    setInput(''); setBusy(true);
    const history = msgs.map(m => ({ role: m.role, content: m.content }));
    setMsgs(m => [...m, { role: 'user', content: q }, { role: 'assistant', content: '' }]);
    const put = (t: string) => setMsgs(m => [...m.slice(0, -1), { ...m[m.length - 1], content: t }]);
    const local = periodAnswer(q);
    if (local) { setMsgs(m => [...m.slice(0, -1), { role: 'assistant', content: local, sources: model.sources, engine: 'built-in', q }]); if (speakOn) speak(brief(local)); setBusy(false); return; }
    try { const a = await ask(q, model, settings, history, put); setMsgs(m => [...m.slice(0, -1), { role: 'assistant', content: a.text, sources: a.sources, engine: a.engine, q }]); if (speakOn) speak(brief(a.text)); }
    catch { put('Something went wrong answering that. Try again.'); }
    finally { setBusy(false); }
  };
  const engineLabel = { llm: llmLabel(), cloud: 'Workspace model', claude: 'Claude', 'built-in': 'Built-in answers' }[engine];

  if (!dash.has.any) return <><PageHead eyebrow="Assistant" title="Ask your data" /><NoData onUpload={onUpload} /></>;
  return <>
    <PageHead eyebrow="Assistant" title="Ask your data" sub={`Answers come from ${model.sources.length} file${model.sources.length === 1 ? '' : 's'} you've allowed it to use, through ${model.asOf}.`}
      right={<div className="flex items-center gap-2"><SpeakToggle on={speakOn} set={setSpeakOn} /><span className="chip chip-accent"><Cpu size={12} /> {engineLabel}</span>{msgs.length > 0 && <button className="btn btn-ghost !h-8 text-[12.5px]" onClick={() => setMsgs([])}><Trash2 size={14} /> Clear</button>}</div>} />
    <section className="card !p-0 flex flex-col min-h-[calc(100vh-260px)] overflow-hidden">
      <div className="flex-1 overflow-y-auto p-5 grid gap-4 content-start">
        {msgs.length === 0 && <div className="grid gap-4 py-6 justify-items-center text-center">
          <div className="w-11 h-11 rounded-xl bg-accent-soft text-accent grid place-items-center"><Sparkles size={20} /></div>
          <div><p className="display text-[24px]">What do you want to know?</p><p className="text-muted text-[13px]">Questions are answered from a summary of your data, with the numbers shown.</p></div>
          <div className="flex flex-wrap gap-2 justify-center max-w-[720px]">{suggestions(model).map(s => <button key={s} onClick={() => send(s)} className="chip !h-8 !px-3 !text-[12.5px] hover:!bg-accent-soft hover:!text-ink !font-medium">{s}</button>)}</div>
        </div>}
        {msgs.map((m, i) => m.role === 'user'
          ? <div key={i} className="justify-self-end max-w-[80%] rounded-2xl rounded-br-md bg-accent text-accent-ink px-4 py-2.5 text-[14px]">{m.content}</div>
          : <div key={i} className="max-w-[88%] grid gap-1.5">
            <div className="rounded-2xl rounded-bl-md bg-sunken px-4 py-3 text-[14px] leading-relaxed">{m.content ? <Markdown text={m.content} /> : <span className="typing" aria-label="Thinking"><i /><i /><i /></span>}</div>
            {m.q && related(m.q, model.insights).length > 0 && <div className="flex flex-wrap gap-1.5 items-center pl-1" aria-label="Suggested actions"><span className="text-[11.5px] text-faint">Suggested actions:</span>{related(m.q, model.insights).map(x => <button key={x.id} className="btn !h-7 text-[12px]" onClick={() => ap.open(x)}><Zap size={12} /> {x.title.length > 54 ? x.title.slice(0, 52) + '…' : x.title}</button>)}</div>}
            {m.sources && m.sources.length > 0 && <p className="text-[11.5px] text-faint flex items-center gap-1.5 pl-1"><FileText size={12} /> {m.sources.length} source{m.sources.length > 1 ? 's' : ''}: {m.sources.slice(0, 3).join(', ')}{m.sources.length > 3 ? '…' : ''}{m.engine ? ` · ${m.engine === 'built-in' ? 'computed, no AI' : m.engine === 'llm' ? 'phrased by your AI model' : 'AI'}` : ''}</p>}
          </div>)}
        <div ref={end} />
      </div>
      <form className="border-t border-line p-3 flex items-end gap-2" onSubmit={e => { e.preventDefault(); send(); }}>
        <textarea className="input !min-h-[44px] max-h-40 resize-none" rows={1} id="ask-input" value={input} onChange={e => setInput(e.target.value)} placeholder="e.g. Which channel should get more budget next month?"
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label="Question" />
        <MicButton onText={setInput} onDone={t => send(t)} />
        <button className="btn btn-primary !h-11 !w-11 !p-0 justify-center shrink-0" disabled={busy || !input.trim()} aria-label="Send"><ArrowUp size={18} /></button>
      </form>
    </section>
  </>;
}

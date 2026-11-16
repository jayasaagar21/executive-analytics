import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2, VolumeX, X, ArrowUp, AudioLines } from 'lucide-react';
import { brief, canListen, canSpeak, getVoicePrefs, listen, setVoicePrefs, speak, stopSpeaking } from '../lib/voice';
import { answer, interpret, type ViewId } from '../lib/converse';
import { useToast } from '../state/toast';
import { useData } from '../state/data';
import { useActionPanel } from './ActionPanel';

/** Mic button: fills the input while you talk, submits when you stop. Hidden where the browser can't listen. */
export function MicButton({ onText, onDone, className = '' }: { onText: (t: string) => void; onDone: (t: string) => void; className?: string }) {
  const [on, setOn] = useState(false); const stop = useRef<() => void>(() => {}); const toast = useToast();
  useEffect(() => () => stop.current(), []);
  if (!canListen()) return null;
  return <button type="button" className={`btn !h-11 !w-11 !p-0 justify-center shrink-0 ${on ? '!bg-bad !text-white !border-bad animate-pulse' : ''} ${className}`} aria-label={on ? 'Stop listening' : 'Speak your question'} title={on ? 'Stop' : 'Speak'}
    onClick={() => { if (on) { stop.current(); return; } setOn(true); stop.current = listen(onText, t => { setOn(false); if (t) onDone(t); }, m => { setOn(false); toast(m, 'error'); }); }}>
    {on ? <Square size={16} /> : <Mic size={17} />}
  </button>;
}

/** Toggle for reading answers aloud; remembered per browser. */
export function useSpeakReplies(): [boolean, (v: boolean) => void] {
  const [v, set] = useState(() => getVoicePrefs().replies);
  return [v, (x: boolean) => { set(x); if (!x) stopSpeaking(); setVoicePrefs({ replies: x }); }];
}
export function SpeakToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  if (!canSpeak()) return null;
  return <button type="button" className={`btn btn-ghost !h-8 text-[12.5px] ${on ? '!text-accent' : ''}`} onClick={() => set(!on)} aria-pressed={on} title="Read answers aloud">{on ? <Volume2 size={14} /> : <VolumeX size={14} />} {on ? 'Voice replies on' : 'Voice replies off'}</button>;
}

const rich = (t: string) => t.split('\n').filter(l => l.trim()).map((l, i) => <p key={i} className={/^[-•]/.test(l.trim()) ? 'pl-3' : ''}>{l.replace(/^[-•]\s*/, '• ').split(/(\*\*[^*]+\*\*)/g).map((p, n) => (p.startsWith('**') ? <b key={n} className="font-semibold">{p.slice(2, -2)}</b> : <Fragment key={n}>{p.replace(/\*/g, '')}</Fragment>))}</p>);
type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';
const EXAMPLES = ['Brief me', 'Open insights', 'Message the SEO team about the organic drop', 'What happened last week?', 'Show the last 30 days'];

/**
 * The voice assistant, available on every screen. Say or type a command ("open insights",
 * "message finance about overdue invoices") or a question; it acts, shows the answer and reads it back.
 */
export function VoiceDock({ go, onUpload }: { go: (v: ViewId) => void; onUpload: () => void }) {
  const { model, settings, setSettings, visibleDocs } = useData(); const ap = useActionPanel();
  const [open, setOpen] = useState(false); const [phase, setPhase] = useState<Phase>('idle');
  const [heard, setHeard] = useState(''); const [reply, setReply] = useState(''); const [typed, setTyped] = useState('');
  const [prefs, setPrefs] = useState(getVoicePrefs);
  const stop = useRef<() => void>(() => {}); const hist = useRef<{ role: 'user' | 'assistant'; content: string }[]>([]); const alive = useRef(true);
  const live = useRef({ model, settings, visibleDocs }); live.current = { model, settings, visibleDocs };
  useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current(); stopSpeaking(); }; }, []);
  const update = (p: Partial<typeof prefs>) => setPrefs(setVoicePrefs(p));
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); stop.current(); stopSpeaking(); setPhase('idle'); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open]);

  const start = useCallback(() => {
    if (!canListen()) return; stopSpeaking(); setHeard(''); setPhase('listening');
    stop.current = listen(setHeard, t => { if (t) run(t, true); else setPhase('idle'); }, m => { setPhase('idle'); setReply(m); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (text: string, spoken: boolean) => {
    const { model, settings, visibleDocs } = live.current;
    setHeard(text); setPhase('thinking');
    const cmd = interpret(text, model, settings); let out = '', again = getVoicePrefs().handsFree && spoken;
    if (cmd.type === 'stop') { stopSpeaking(); setReply(''); setPhase('idle'); return; }
    if (cmd.type === 'nav') { go(cmd.view); out = cmd.say; }
    else if (cmd.type === 'range') { setSettings({ range: cmd.range }); out = cmd.say; }
    else if (cmd.type === 'theme') { setSettings({ theme: cmd.theme }); out = cmd.say; }
    else if (cmd.type === 'upload') { onUpload(); out = cmd.say; again = false; }
    else if (cmd.type === 'act') { ap.open(cmd.insight, cmd.tab); out = cmd.say; again = false; }
    else if (cmd.type === 'brief' || cmd.type === 'help') out = cmd.say;
    else {
      try { const a = await answer(cmd.question, model, settings, visibleDocs.filter(d => d.includeInAssistant), hist.current); out = a.text; hist.current = [...hist.current, { role: 'user' as const, content: cmd.question }, { role: 'assistant' as const, content: a.text }].slice(-8); }
      catch { out = 'Something went wrong answering that. Please try again.'; }
    }
    if (!alive.current) return;
    setReply(out);
    if (getVoicePrefs().replies && canSpeak()) { setPhase('speaking'); await speak(cmd.type === 'ask' ? brief(out) : out); if (!alive.current) return; }
    setPhase('idle');
    if (again && alive.current) start();
  };
  const toggleMic = () => { if (phase === 'listening') { stop.current(); return; } if (phase === 'speaking') { stopSpeaking(); setPhase('idle'); return; } start(); };
  const label = { idle: canListen() ? 'Press the mic and speak, or type below' : 'Type a command or question', listening: 'Listening…', thinking: 'Working…', speaking: 'Speaking… press to stop' }[phase];

  return <div className="relative">
    <button className={`btn !px-2.5 ${open ? '!border-accent !text-accent' : ''} ${phase === 'listening' ? '!bg-bad !text-white !border-bad animate-pulse' : ''}`} onClick={() => { const o = !open; setOpen(o); if (o && canListen() && phase === 'idle') start(); if (!o) { stop.current(); stopSpeaking(); setPhase('idle'); } }} aria-label="Voice assistant" title="Voice assistant" id="voice-dock-btn"><AudioLines size={17} /><span className="hidden md:inline">Voice</span></button>
    {open && <div className="card rise !p-0 absolute right-0 top-11 w-[min(380px,calc(100vw-24px))] z-40 shadow-xl overflow-hidden" role="dialog" aria-label="Voice assistant" id="voice-dock">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-line">
        {canListen() && <button onClick={toggleMic} className={`w-11 h-11 rounded-full grid place-items-center shrink-0 text-white ${phase === 'listening' ? 'bg-bad animate-pulse' : phase === 'speaking' ? 'bg-warn' : 'bg-accent'}`} aria-label={phase === 'listening' ? 'Stop listening' : phase === 'speaking' ? 'Stop speaking' : 'Start listening'} id="voice-mic">{phase === 'idle' || phase === 'thinking' ? <Mic size={19} /> : <Square size={16} />}</button>}
        <div className="flex-1 min-w-0"><p className="text-[13px] font-semibold" aria-live="polite" id="voice-status">{label}</p><p className="text-[12.5px] text-muted truncate" id="voice-heard">{heard ? `“${heard}”` : 'Commands and questions both work.'}</p></div>
        <button className="btn btn-ghost !h-8 !px-2" onClick={() => { setOpen(false); stop.current(); stopSpeaking(); setPhase('idle'); }} aria-label="Close"><X size={16} /></button>
      </div>
      {reply ? <div className="px-4 py-3 text-[13.5px] leading-relaxed grid gap-1.5 max-h-[42vh] overflow-y-auto" id="voice-reply">{rich(reply)}</div>
        : <div className="px-4 py-3 flex flex-wrap gap-1.5">{EXAMPLES.map(e => <button key={e} className="chip !h-auto !py-1 hover:!bg-accent-soft" onClick={() => run(e, false)}>{e}</button>)}</div>}
      <form className="flex gap-2 px-3 py-2.5 border-t border-line" onSubmit={e => { e.preventDefault(); const t = typed.trim(); if (t) { setTyped(''); run(t, false); } }}>
        <input className="input !h-9" value={typed} onChange={e => setTyped(e.target.value)} placeholder="Type a command or question" aria-label="Command or question" id="voice-input" />
        <button className="btn btn-primary !h-9 !w-9 !p-0 justify-center shrink-0" disabled={!typed.trim() || phase === 'thinking'} aria-label="Run"><ArrowUp size={16} /></button>
      </form>
      <div className="flex items-center gap-4 px-4 py-2 border-t border-line text-[12px] text-muted">
        {canSpeak() && <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" className="accent-[var(--accent)]" checked={prefs.replies} onChange={e => { update({ replies: e.target.checked }); if (!e.target.checked) stopSpeaking(); }} /> Spoken replies</label>}
        {canListen() && <label className="flex items-center gap-1.5 cursor-pointer" title="Keeps listening after each reply until you say stop"><input type="checkbox" className="accent-[var(--accent)]" checked={prefs.handsFree} onChange={e => update({ handsFree: e.target.checked })} /> Hands-free</label>}
        <button className="ml-auto underline" onClick={() => { go('settings'); setOpen(false); }}>Voice settings</button>
      </div>
    </div>}
  </div>;
}

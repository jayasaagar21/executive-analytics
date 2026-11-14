import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2, VolumeX } from 'lucide-react';
import { canListen, canSpeak, listen, stopSpeaking } from '../lib/voice';
import { useToast } from '../state/toast';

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
  const [v, set] = useState(() => { try { return localStorage.getItem('ea.speak') === '1'; } catch { return false; } });
  return [v, (x: boolean) => { set(x); if (!x) stopSpeaking(); try { localStorage.setItem('ea.speak', x ? '1' : '0'); } catch { /* ignore */ } }];
}
export function SpeakToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  if (!canSpeak()) return null;
  return <button type="button" className={`btn btn-ghost !h-8 text-[12.5px] ${on ? '!text-accent' : ''}`} onClick={() => set(!on)} aria-pressed={on} title="Read answers aloud">{on ? <Volume2 size={14} /> : <VolumeX size={14} />} {on ? 'Voice replies on' : 'Voice replies off'}</button>;
}

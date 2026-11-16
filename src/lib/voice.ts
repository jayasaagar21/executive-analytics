/**
 * Voice, entirely in the browser (Web Speech API): no keys, no server, nothing recorded.
 * - Listening: Chrome, Edge and Safari. Firefox has no speech recognition, so the mic hides itself there.
 * - Speaking: a professional female voice, picked from what the device offers. Neural ("Natural")
 *   voices are preferred, British English first, then American; the user can choose another in
 *   Settings → Voice. Long replies are spoken sentence by sentence so the browser never cuts them off.
 */
type Rec = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
export interface VoicePrefs { voice: string; rate: number; replies: boolean; handsFree: boolean; lang: string }
const KEY = 'ea.voice';
const DEFAULTS: VoicePrefs = { voice: '', rate: 1, replies: true, handsFree: false, lang: 'en-US' };
export function getVoicePrefs(): VoicePrefs { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULTS; } }
export function setVoicePrefs(p: Partial<VoicePrefs>) { const v = { ...getVoicePrefs(), ...p }; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } return v; }

export function canListen() { return typeof window !== 'undefined' && !!((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition); }
export function canSpeak() { return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; }

/* ── choosing the voice ── */
const FEMALE = /\b(sonia|libby|maisie|aria|jenny|ava|emma|michelle|ana|samantha|karen|moira|tessa|serena|kate|fiona|victoria|allison|susan|zira|hazel|heera|neerja|natasha|clara|catherine|martha|stephanie|nicky|female|woman)\b/i;
const MALE = /\b(guy|ryan|thomas|daniel|david|mark|george|alex|fred|oliver|james|william|brian|andrew|christopher|eric|roger|steffan|arthur|aaron|rishi|ravi|male|man)\b/i;
/** Preference order. Higher is better; 0 means "not a voice we would pick by default". */
export function voiceScore(v: { name: string; lang: string }): number {
  const n = v.name, lang = v.lang.replace('_', '-').toLowerCase();
  if (!lang.startsWith('en')) return 0;
  if (MALE.test(n) && !FEMALE.test(n)) return 0;
  const female = FEMALE.test(n) || /google (uk english female|us english)/i.test(n); if (!female) return 0;
  let s = 10;
  if (/natural|neural|premium|enhanced|siri/i.test(n)) s += 60;            // neural voices sound like a person
  if (/online/i.test(n)) s += 5;
  if (lang === 'en-gb') s += 30; else if (lang === 'en-us') s += 24; else if (lang === 'en-au' || lang === 'en-ie') s += 12; else if (lang === 'en-in') s += 10; else s += 6;
  const order = ['sonia', 'libby', 'aria', 'jenny', 'ava', 'emma', 'google uk english female', 'serena', 'samantha', 'kate', 'google us english', 'karen', 'moira', 'hazel', 'zira'];
  const i = order.findIndex(x => n.toLowerCase().includes(x)); if (i >= 0) s += order.length - i;
  return s;
}
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!canSpeak()) return Promise.resolve([]);
  const now = speechSynthesis.getVoices(); if (now.length) return Promise.resolve(now);
  return new Promise(res => { const done = () => res(speechSynthesis.getVoices()); speechSynthesis.addEventListener('voiceschanged', done, { once: true }); setTimeout(done, 1500); });
}
/** Female English voices on this device, best first. */
export async function femaleVoices() { return (await loadVoices()).filter(v => voiceScore(v) > 0).sort((a, b) => voiceScore(b) - voiceScore(a)); }
export async function pickVoice(prefs = getVoicePrefs()): Promise<SpeechSynthesisVoice | null> {
  const all = await loadVoices(); if (!all.length) return null;
  return all.find(v => v.name === prefs.voice) ?? (await femaleVoices())[0] ?? all.find(v => v.lang.toLowerCase().startsWith('en')) ?? null;
}

/* ── speaking ── */
/** Markdown answer → text that reads well aloud. */
export function speechText(text: string): string {
  return text.replace(/\*Check before use:[^*]*\*/g, '').replace(/\*\*|\*|#+ |`/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/×/g, ' times ').replace(/→/g, ' to ').replace(/↔/g, ' and ').replace(/≈/g, ' about ')
    .replace(/\$(\d[\d,.]*)\s?K\b/g, '$1 thousand dollars').replace(/\$(\d[\d,.]*)\s?M\b/g, '$1 million dollars').replace(/(\d)K\b/g, '$1 thousand').replace(/(\d)M\b/g, '$1 million')
    .replace(/\br = (-?[\d.]+)/g, 'correlation $1').replace(/\bROAS\b/g, 'return on ad spend').replace(/\bCPA\b/g, 'cost per acquisition').replace(/\bCTR\b/g, 'click-through rate').replace(/\bGA4\b/g, 'G A 4')
    .replace(/[“”"]/g, '').replace(/\s*\/\s*/g, ' ').replace(/\(not set\)/g, 'not set').replace(/\n{2,}/g, '. ').replace(/\n/g, '. ').replace(/\.\s*\./g, '.').replace(/:\s*\./g, ':').replace(/\s+/g, ' ').trim();
}
/** The short spoken version: the answer and its top two supporting points. The rest stays on screen. */
export function brief(text: string, maxPoints = 2): string {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean).filter(l => !/^\*Check before use/.test(l) && !/^Open \*\*Explore/.test(l));
  const head = lines.find(l => !/^[-•]|^\d+\./.test(l)) ?? lines[0] ?? '';
  const points = lines.filter(l => /^[-•]|^\d+\./.test(l)).slice(0, maxPoints);
  const tail = lines.filter(l => !/^[-•]|^\d+\./.test(l) && l !== head).slice(-1)[0];
  return [head, ...points, tail && tail.length < 220 && !/^\*\*[^*]+\*\*$/.test(tail) ? tail : ''].filter(Boolean).join('\n');
}
let speakToken = 0;
/** Speak; resolves when finished (or cancelled). */
export async function speak(text: string, prefs = getVoicePrefs()): Promise<void> {
  if (!canSpeak()) return;
  const my = ++speakToken; speechSynthesis.cancel();
  const voice = await pickVoice(prefs); if (my !== speakToken) return;
  const clean = speechText(text).slice(0, 1600); if (!clean) return;
  const parts = (clean.match(/[^.!?;]+[.!?;]?/g) ?? [clean]).map(s => s.trim()).filter(Boolean).reduce<string[]>((acc, s) => { const last = acc[acc.length - 1]; if (last && (last + ' ' + s).length < 190) acc[acc.length - 1] = last + ' ' + s; else acc.push(s); return acc; }, []);
  for (const p of parts) {
    if (my !== speakToken) return;
    await new Promise<void>(res => { const u = new SpeechSynthesisUtterance(p); if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-GB'; u.rate = prefs.rate; u.pitch = 1; let fin = false; const end = () => { if (!fin) { fin = true; clearTimeout(guard); res(); } }; const guard = setTimeout(end, 2500 + p.length * 110); // some browsers never fire onend; never leave the assistant stuck
      u.onend = end; u.onerror = end; speechSynthesis.speak(u); });
  }
}
export function stopSpeaking() { speakToken++; if (canSpeak()) speechSynthesis.cancel(); }
export const isSpeaking = () => canSpeak() && speechSynthesis.speaking;

/* ── listening ── */
/** Start listening. onText gets the running transcript; onDone the final text. Returns stop(). */
export function listen(onText: (t: string) => void, onDone: (t: string) => void, onError?: (msg: string) => void): () => void {
  const C = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
  if (!C) { onError?.('Voice input is not supported in this browser. Use Chrome, Edge or Safari.'); return () => {}; }
  stopSpeaking();
  const r = new C(); r.lang = getVoicePrefs().lang || 'en-US'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let text = '', failed = false;
  r.onresult = e => { text = Array.from(e.results).map(x => x[0].transcript).join(' '); onText(text); };
  r.onerror = e => { if (e.error === 'aborted') return; failed = true; onError?.(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone access is blocked. Allow it in the address bar and try again.' : e.error === 'no-speech' ? 'I did not hear anything. Try again.' : e.error === 'network' ? 'Speech recognition needs a connection in this browser.' : 'Voice input stopped: ' + e.error); };
  r.onend = () => { if (!failed) onDone(text.trim()); };
  try { r.start(); } catch { onError?.('Could not start the microphone.'); }
  return () => { try { r.stop(); } catch { /* already stopped */ } };
}

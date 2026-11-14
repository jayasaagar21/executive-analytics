/**
 * Optional voice: speech-to-text and text-to-speech with the browser's built-in Web Speech API.
 * No keys, no server. Speech input works in Chrome, Edge and Safari; Firefox has no recognition,
 * so the mic button hides itself there. Spoken replies work in every modern browser.
 */
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

export function canListen() { return typeof window !== 'undefined' && !!((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition); }
export function canSpeak() { return typeof window !== 'undefined' && 'speechSynthesis' in window; }

/** Start listening. Calls onText with the running transcript; onDone with the final text. Returns stop(). */
export function listen(onText: (t: string) => void, onDone: (t: string) => void, onError?: (msg: string) => void): () => void {
  const C = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
  if (!C) { onError?.('Voice input is not supported in this browser. Try Chrome, Edge or Safari.'); return () => {}; }
  const r = new C(); r.lang = navigator.language || 'en-US'; r.interimResults = true; r.continuous = false;
  let text = '';
  r.onresult = e => { text = Array.from(e.results).map(x => x[0].transcript).join(' '); onText(text); };
  r.onerror = e => onError?.(e.error === 'not-allowed' ? 'Microphone permission was blocked.' : e.error === 'no-speech' ? 'No speech heard. Try again.' : 'Voice input stopped: ' + e.error);
  r.onend = () => onDone(text.trim());
  try { r.start(); } catch { onError?.('Could not start the microphone.'); }
  return () => { try { r.stop(); } catch { /* already stopped */ } };
}

/** Read a reply aloud (markdown stripped). */
export function speak(text: string) {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/\*\*|\*|#+ /g, '').replace(/^- /gm, '').replace(/\n+/g, '. ').replace(/×/g, ' times ').slice(0, 1200);
  const u = new SpeechSynthesisUtterance(clean); u.rate = 1.02; u.lang = navigator.language || 'en-US';
  window.speechSynthesis.speak(u);
}
export function stopSpeaking() { if (canSpeak()) window.speechSynthesis.cancel(); }

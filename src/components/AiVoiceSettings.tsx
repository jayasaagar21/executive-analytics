import { useEffect, useState } from 'react';
import { Cpu, AudioLines, Play, Plug, Trash2, Send } from 'lucide-react';
import { Panel } from './ui';
import { useData } from '../state/data';
import { useToast } from '../state/toast';
import { getLlm, listModels, llmReady, PROVIDERS, setLlm, testLlm, type LlmConfig, type Provider } from '../lib/llm';
import { canListen, canSpeak, femaleVoices, getVoicePrefs, setVoicePrefs, speak, stopSpeaking } from '../lib/voice';

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => <label className="grid sm:grid-cols-[200px_1fr] gap-1 sm:gap-4 items-center"><span className="text-[13px]"><span className="font-medium">{label}</span>{hint && <span className="block text-[12px] text-muted">{hint}</span>}</span><span className="min-w-0">{children}</span></label>;

export function AiSettings() {
  const toast = useToast();
  const [c, setC] = useState<LlmConfig>(getLlm); const [models, setModels] = useState<string[]>([]); const [busy, setBusy] = useState<'' | 'test' | 'models'>(''); const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const save = (p: Partial<LlmConfig>) => { const next = { ...c, ...p }; setC(next); setLlm(next); setStatus(null); };
  const pick = (provider: Provider) => { if (provider === 'none') { save({ provider, apiKey: '', model: '', baseUrl: '' }); setModels([]); return; } const d = PROVIDERS[provider]; save({ provider, model: d.model, baseUrl: provider === 'custom' ? d.baseUrl : '', apiKey: '' }); setModels([]); };
  const load = async () => { setBusy('models'); try { const m = await listModels(c); setModels(m); if (m.length && !m.includes(c.model)) save({ model: m[0] }); toast(m.length ? `${m.length} models available.` : 'The provider returned no models.', m.length ? undefined : 'error'); } catch (e) { setStatus({ ok: false, text: e instanceof Error ? e.message : 'Could not list models.' }); } finally { setBusy(''); } };
  const test = async () => { setBusy('test'); try { await testLlm(c); setStatus({ ok: true, text: `Connected. ${c.model} answered.` }); } catch (e) { setStatus({ ok: false, text: e instanceof Error ? e.message : 'The test failed.' }); } finally { setBusy(''); } };
  const d = c.provider === 'none' ? null : PROVIDERS[c.provider];
  return <Panel id="ai" title={<span className="flex items-center gap-2"><Cpu size={16} /> AI model <span className="chip">optional</span></span>} sub="Everything works without one: numbers, insights, actions and answers are computed in your browser. Connect a model only if you want answers and drafts phrased by AI. It is given a summary of computed figures, never your files, and any figure it states that is not in your data is flagged.">
    <div className="grid gap-3.5">
      <Field label="Model provider"><select className="input" id="ai-provider" value={c.provider} onChange={e => pick(e.target.value as Provider)}><option value="none">None · built-in answers</option>{(Object.keys(PROVIDERS) as (keyof typeof PROVIDERS)[]).map(p => <option key={p} value={p}>{PROVIDERS[p].label}</option>)}</select></Field>
      {d && <>
        {c.provider === 'custom' && <Field label="Address" hint="An OpenAI-compatible /v1 endpoint"><input className="input font-mono text-[12.5px]" id="ai-base" value={c.baseUrl} onChange={e => save({ baseUrl: e.target.value.trim() })} placeholder={d.baseUrl} /></Field>}
        <Field label={d.needsKey ? 'API key' : 'API key (if required)'} hint={d.hint}><input className="input font-mono text-[12.5px]" id="ai-key" type="password" autoComplete="off" value={c.apiKey} onChange={e => save({ apiKey: e.target.value.trim() })} placeholder="Paste your key" /></Field>
        <Field label="Model" hint="Load the list from the provider, or type a model name"><span className="flex gap-2"><input className="input font-mono text-[12.5px]" id="ai-model" list="ai-models" value={c.model} onChange={e => save({ model: e.target.value.trim() })} placeholder="model name" /><datalist id="ai-models">{models.map(m => <option key={m} value={m} />)}</datalist><button className="btn shrink-0" onClick={load} disabled={busy !== '' || (d.needsKey && !c.apiKey)} id="ai-load">{busy === 'models' ? 'Loading…' : 'Load models'}</button></span></Field>
        <div className="flex items-center gap-2 flex-wrap">
          <button className="btn btn-primary" onClick={test} disabled={busy !== '' || !llmReady(c)} id="ai-test"><Plug size={14} /> {busy === 'test' ? 'Testing…' : 'Test connection'}</button>
          <button className="btn btn-ghost btn-danger" onClick={() => pick('none')}><Trash2 size={14} /> Disconnect</button>
          {status && <span className={`text-[12.5px] ${status.ok ? 'text-good' : 'text-bad'}`} id="ai-status" role="status">{status.text}</span>}
        </div>
        <p className="text-[12px] text-faint">The key is kept in this browser only and is sent straight to {c.provider === 'custom' ? 'the address above' : d.label.split(' · ')[0]}. It is not saved with your workspace or shared with your team. Use a key with a spending limit.</p>
      </>}
    </div>
  </Panel>;
}

export function VoiceSettings() {
  const { settings, setSettings } = useData();
  const [p, setP] = useState(getVoicePrefs); const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => { femaleVoices().then(setVoices); return () => stopSpeaking(); }, []);
  const save = (x: Partial<typeof p>) => setP(setVoicePrefs(x));
  const chosen = voices.find(v => v.name === p.voice) ?? voices[0];
  return <>
    <Panel id="voice" title={<span className="flex items-center gap-2"><AudioLines size={16} /> Voice</span>} sub="Speak commands and questions from the Voice button on any screen. Replies are read in a professional female voice. It runs in your browser: no account, no key, nothing recorded.">
      <div className="grid gap-3.5">
        {!canSpeak() ? <p className="text-[13px] text-muted">This browser cannot speak replies.</p> : <>
          <Field label="Voice" hint={voices.length ? 'Female English voices on this device, best first' : 'No female English voice found on this device; the default voice is used'}><span className="flex gap-2"><select className="input" id="voice-pick" value={chosen?.name ?? ''} onChange={e => save({ voice: e.target.value })}>{voices.map((v, i) => <option key={v.name} value={v.name}>{v.name.replace(/Microsoft |Online \(Natural\) - /g, '').trim()} · {v.lang}{i === 0 ? ' · recommended' : ''}</option>)}{!voices.length && <option value="">Device default</option>}</select><button className="btn shrink-0" id="voice-preview" onClick={() => speak('Good morning. Revenue is up four percent on last month, and two things need your attention today.', { ...p, voice: chosen?.name ?? '' })}><Play size={14} /> Preview</button></span></Field>
          <Field label="Speaking pace"><span className="flex items-center gap-3"><input type="range" min={0.8} max={1.3} step={0.05} value={p.rate} onChange={e => save({ rate: +e.target.value })} className="flex-1 accent-[var(--accent)]" aria-label="Speaking pace" /><span className="num text-[12.5px] w-10 text-right">{p.rate.toFixed(2)}×</span></span></Field>
          <Field label="Read replies aloud"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={p.replies} onChange={e => save({ replies: e.target.checked })} aria-label="Read replies aloud" /></Field>
        </>}
        {canListen() ? <>
          <Field label="Hands-free" hint="Keeps listening after each reply until you say “stop”"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={p.handsFree} onChange={e => save({ handsFree: e.target.checked })} aria-label="Hands-free" /></Field>
          <Field label="I speak"><select className="input" value={p.lang} onChange={e => save({ lang: e.target.value })} aria-label="Spoken language">{[['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IN', 'English (India)'], ['en-AU', 'English (Australia)']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        </> : <p className="text-[13px] text-muted">This browser cannot listen (Firefox has no speech recognition). Use Chrome, Edge or Safari to speak; typing commands works everywhere.</p>}
        <p className="text-[12px] text-faint">Try: “Brief me” · “Open insights” · “Show the last 30 days” · “Message finance about overdue invoices” · “Book a meeting about the organic drop” · “What happened last week?” · “Stop”.</p>
      </div>
    </Panel>
    <Panel id="sending" title={<span className="flex items-center gap-2"><Send size={16} /> Sending</span>} sub="Where the Send and Schedule buttons open the drafted message or invite. Nothing leaves your account until you press send there.">
      <Field label="Send with"><select className="input" id="send-via" value={settings.sendVia ?? 'gmail'} onChange={e => setSettings({ sendVia: e.target.value as 'gmail' })}><option value="gmail">Gmail and Google Calendar</option><option value="outlook">Outlook mail and calendar</option><option value="mail">This device's email app (.ics invites)</option></select></Field>
    </Panel>
  </>;
}

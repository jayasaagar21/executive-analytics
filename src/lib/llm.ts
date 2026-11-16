/**
 * Optional AI model, chosen by the user in Settings → AI model.
 * Nothing in the app needs it: every number, insight and action is computed in the browser.
 * When a model is connected it is used only to phrase answers and rewrite drafts, from a
 * summary of figures the app has already computed, and its figures are checked back against
 * that summary (see unverifiedNumbers).
 *
 * The key stays in this browser (localStorage) and requests go straight from the browser
 * to the provider; there is no server in between.
 */
export type Provider = 'none' | 'anthropic' | 'openai' | 'gemini' | 'custom';
export interface LlmConfig { provider: Provider; apiKey: string; model: string; baseUrl: string }
export type Msg = { role: 'user' | 'assistant'; content: string };

export const PROVIDERS: Record<Exclude<Provider, 'none'>, { label: string; model: string; baseUrl: string; needsKey: boolean; hint: string }> = {
  anthropic: { label: 'Anthropic · Claude', model: 'claude-sonnet-5-5', baseUrl: 'https://api.anthropic.com', needsKey: true, hint: 'Key from console.anthropic.com' },
  openai: { label: 'OpenAI · GPT', model: '', baseUrl: 'https://api.openai.com/v1', needsKey: true, hint: 'Key from platform.openai.com' },
  gemini: { label: 'Google · Gemini', model: '', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, hint: 'Key from aistudio.google.com' },
  custom: { label: 'Own / local model (OpenAI-compatible)', model: '', baseUrl: 'http://localhost:11434/v1', needsKey: false, hint: 'Ollama, LM Studio, vLLM, Azure, Groq, Mistral, OpenRouter…' },
};
const KEY = 'ea.llm';
const NONE: LlmConfig = { provider: 'none', apiKey: '', model: '', baseUrl: '' };
let cached: LlmConfig | null = null; const subs = new Set<() => void>();
export function getLlm(): LlmConfig { if (cached) return cached; try { cached = { ...NONE, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { cached = NONE; } return cached!; }
export function setLlm(c: LlmConfig) { cached = c; try { if (c.provider === 'none') localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode */ } subs.forEach(f => f()); }
export const onLlmChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function llmReady(c = getLlm()) { return c.provider !== 'none' && !!c.model && (!!c.apiKey || !PROVIDERS[c.provider].needsKey); }
export const llmLabel = (c = getLlm()) => (c.provider === 'none' ? 'Built-in' : `${PROVIDERS[c.provider].label.split(' · ').pop()!.split(' (')[0]} · ${c.model}`);

const base = (c: LlmConfig) => (c.baseUrl || PROVIDERS[c.provider as 'openai'].baseUrl).replace(/\/+$/, '');
async function http(url: string, init: RequestInit, timeoutMs = 60000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    const text = await r.text(); let json: unknown = null; try { json = JSON.parse(text); } catch { /* not json */ }
    if (!r.ok) { const j = json as { error?: { message?: string } | string } | null; const msg = typeof j?.error === 'string' ? j.error : j?.error?.message; throw new Error(r.status === 401 || r.status === 403 ? 'The provider rejected the key.' : r.status === 404 ? `Model or address not found (${msg ?? r.status}).` : r.status === 429 ? 'Rate limit or quota reached at the provider.' : msg ?? `The provider answered ${r.status}.`); }
    return json as Record<string, unknown>;
  } catch (e) { if ((e as Error).name === 'AbortError') throw new Error('The model took too long to answer.'); if (e instanceof TypeError) throw new Error('Could not reach the model. Check the address, your connection, and that the provider allows browser requests.'); throw e; }
  finally { clearTimeout(t); }
}

/** One completion. Throws with a readable message when the provider refuses. */
export async function complete(system: string, messages: Msg[], c = getLlm(), maxTokens = 700): Promise<string> {
  if (!llmReady(c)) throw new Error('No AI model is connected.');
  if (c.provider === 'anthropic') {
    const j = await http(`${base(c)}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': c.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: c.model, max_tokens: maxTokens, system, messages }) });
    return ((j.content as { type: string; text?: string }[]) ?? []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  }
  if (c.provider === 'gemini') {
    const j = await http(`${base(c)}/models/${encodeURIComponent(c.model.replace(/^models\//, ''))}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.apiKey }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), generationConfig: { maxOutputTokens: maxTokens, temperature: 0.2 } }) });
    return (((j.candidates as { content?: { parts?: { text?: string }[] } }[]) ?? [])[0]?.content?.parts ?? []).map(p => p.text ?? '').join('').trim();
  }
  const headers: Record<string, string> = { 'content-type': 'application/json' }; if (c.apiKey) headers.authorization = `Bearer ${c.apiKey}`;
  const j = await http(`${base(c)}/chat/completions`, { method: 'POST', headers, body: JSON.stringify({ model: c.model, messages: [{ role: 'system', content: system }, ...messages], temperature: 0.2 }) });
  return String(((j.choices as { message?: { content?: string } }[]) ?? [])[0]?.message?.content ?? '').trim();
}

/** The models this key can use, straight from the provider, so the list is never out of date. */
export async function listModels(c: LlmConfig): Promise<string[]> {
  if (c.provider === 'none') return [];
  if (c.provider === 'anthropic') { const j = await http(`${base(c)}/v1/models?limit=100`, { headers: { 'x-api-key': c.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } }, 15000); return ((j.data as { id: string }[]) ?? []).map(m => m.id); }
  if (c.provider === 'gemini') { const j = await http(`${base(c)}/models?pageSize=200`, { headers: { 'x-goog-api-key': c.apiKey } }, 15000); return ((j.models as { name: string; supportedGenerationMethods?: string[] }[]) ?? []).filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')).map(m => m.name.replace(/^models\//, '')); }
  const headers: Record<string, string> = {}; if (c.apiKey) headers.authorization = `Bearer ${c.apiKey}`;
  const j = await http(`${base(c)}/models`, { headers }, 15000);
  return ((j.data as { id: string }[]) ?? []).map(m => m.id).filter(id => c.provider !== 'openai' || /^(gpt|o\d|chatgpt)/.test(id)).sort();
}
export async function testLlm(c: LlmConfig): Promise<string> { const t = await complete('Reply with the single word: ready', [{ role: 'user', content: 'Are you there?' }], c, 20); if (!t) throw new Error('The model returned an empty reply.'); return t; }

/* ─────────────── guard: every figure an AI answer states must exist in the computed data ─────────────── */
function numbersIn(v: unknown, out: Set<string>) {
  if (typeof v === 'number' && isFinite(v)) { const a = Math.abs(v); for (const x of [a, Math.round(a), +a.toFixed(1), +a.toFixed(2), +(a / 1e3).toFixed(0), +(a / 1e3).toFixed(1), +(a / 1e6).toFixed(1), +(a / 1e6).toFixed(2), +(a * 100).toFixed(0), +(a * 100).toFixed(1)]) out.add(String(x)); }
  else if (typeof v === 'string') for (const m of v.matchAll(/\d[\d,]*(?:\.\d+)?/g)) { const n = Number(m[0].replace(/,/g, '')); if (isFinite(n)) { out.add(String(n)); out.add(String(Math.round(n))); out.add(String(+n.toFixed(1))); } }
  else if (Array.isArray(v)) for (const x of v) numbersIn(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) numbersIn(x, out);
}
/** Figures in `answer` that appear nowhere in `facts` (allowing for rounding and K / M / % forms). Small counts, years and list numbers are ignored. */
export function unverifiedNumbers(answer: string, facts: unknown): string[] {
  const known = new Set<string>(); numbersIn(facts, known);
  const bad: string[] = [];
  for (const m of answer.replace(/^\s*\d+\.\s/gm, '').matchAll(/[$€£₹]?\d[\d,]*(?:\.\d+)?\s?(?:%|[KMB]\b|×|x\b)?/g)) {
    const raw = m[0].trim(); const n = Number(raw.replace(/[^\d.]/g, '')); if (!isFinite(n)) continue;
    if (n < 13 && !/[.%$€£₹KMB×]/.test(raw)) continue;            // "3 things", "top 5", "2 weeks"
    if (/^(19|20)\d\d$/.test(raw)) continue;                        // years
    const forms = [n, Math.round(n), +n.toFixed(1), +n.toFixed(2)].map(String);
    if (!forms.some(f => known.has(f))) bad.push(raw);
  }
  return [...new Set(bad)];
}

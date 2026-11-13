// Supabase Edge Function: answers assistant questions with Claude.
// Deploy:  supabase functions deploy ask
// Secrets: supabase secrets set ANTHROPIC_API_KEY=sk-ant-...  (optional: ANTHROPIC_MODEL)
//
// The browser sends a compact digest of the data the signed-in user is allowed to see
// (computed from rows that row-level security already filtered), never raw files.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return json({ error: 'Sign in first.' }, 401);
    const key = Deno.env.get('ANTHROPIC_API_KEY');
    if (!key) return json({ error: 'AI answers are not set up: add ANTHROPIC_API_KEY to the function secrets.' }, 503);

    const { question, digest, history } = await req.json() as { question: string; digest: unknown; history?: { role: 'user' | 'assistant'; content: string }[] };
    if (!question || question.length > 2000) return json({ error: 'Ask a question under 2,000 characters.' }, 400);

    const system = `You are the analytics assistant inside an executive dashboard. Answer using ONLY the JSON data below; if the answer is not in it, say what data would be needed.
Lead with the direct answer in one sentence, then up to five short bullet points with the numbers that support it, then one recommended action if relevant.
Use markdown: **bold** for key figures, "- " bullets. No tables. Round money and percentages sensibly. Keep it under 160 words.

DATA (as of ${(digest as { asOf?: string })?.asOf ?? 'unknown'}):
${JSON.stringify(digest).slice(0, 60000)}`;

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 700, system, messages: [...(history ?? []).slice(-8), { role: 'user', content: question }] }),
    });
    if (!res.ok) return json({ error: `The AI service returned ${res.status}.` }, 502);
    const out = await res.json();
    const text = (out.content ?? []).map((b: { type: string; text?: string }) => (b.type === 'text' ? b.text : '')).join('').trim();
    await sb.from('ai_usage').insert({ user_id: user.id, model: MODEL, input_tokens: out.usage?.input_tokens ?? 0, output_tokens: out.usage?.output_tokens ?? 0 }).then(() => {}, () => {});
    return json({ text, usage: out.usage, model: MODEL });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Unexpected error' }, 500);
  }
});

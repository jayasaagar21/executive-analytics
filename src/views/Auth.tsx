import { useState } from 'react';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../state/auth';
import { ROLES, type Role } from '../lib/types';

export function AuthScreen() {
  const { mode, signIn, signUp, resetPassword, needsMfa, verifyMfa, startDemo, signOut } = useAuth();
  const [tab, setTab] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState(''), [code, setCode] = useState('');
  const [role, setRole] = useState<Role>('Executive');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ t: 'err' | 'ok'; s: string } | null>(null);
  const run = (fn: () => Promise<unknown>) => async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setMsg(null); try { const r = await fn(); if (typeof r === 'string') setMsg({ t: 'ok', s: r }); } catch (x) { setMsg({ t: 'err', s: x instanceof Error ? x.message : 'Something went wrong.' }); } finally { setBusy(false); } };

  const story = <div className="hidden lg:flex flex-col justify-between bg-nav text-nav-ink p-12 relative overflow-hidden">
    <div className="flex items-center gap-2.5"><div className="w-8 h-8 rounded-lg bg-accent grid place-items-center text-accent-ink"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M4 20V11M10 20V5M16 20v-7M22 20H2" /></svg></div><span className="font-semibold">Executive Analytics</span></div>
    <div className="grid gap-5 max-w-[30ch] relative z-10">
      <h1 className="display text-[52px] leading-[1]">Your numbers, read as one story.</h1>
      <p className="text-nav-muted text-[15px]">Marketing, website, invoices and customers in a single view. Every chart comes from files you upload, and the assistant answers from the same data.</p>
    </div>
    <svg viewBox="0 0 400 140" className="absolute right-0 bottom-24 w-[110%] opacity-50" aria-hidden><path d="M0 120 C60 110 90 100 130 88 S200 70 240 52 S320 40 400 14" fill="none" stroke="var(--accent)" strokeWidth="2.5" /><path d="M0 120 C60 112 100 108 140 100 S220 92 260 80 S340 72 400 62" fill="none" stroke="var(--target)" strokeWidth="1.5" strokeDasharray="5 5" /></svg>
    <p className="text-nav-muted text-[12px] relative z-10">{mode === 'cloud' ? 'Data is stored in your workspace database with per-role access.' : 'Demo workspace: data stays in this browser.'}</p>
  </div>;

  const field = 'grid gap-1.5 text-[13px] font-medium';
  let form;
  if (needsMfa) form = <form onSubmit={run(() => verifyMfa(code))} className="grid gap-4">
    <div className="w-11 h-11 rounded-xl bg-accent-soft text-accent grid place-items-center"><ShieldCheck size={22} /></div>
    <div><h2 className="display text-[30px]">Two-step verification</h2><p className="text-muted">Enter the 6-digit code from your authenticator app.</p></div>
    <input className="input !h-12 text-center font-mono text-[22px] tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" id="mfa" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" autoFocus />
    <button className="btn btn-primary !h-11 justify-center" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Verify'}</button>
    <button type="button" className="text-[13px] text-muted hover:text-ink" onClick={signOut}>Use a different account</button>
  </form>;
  else if (mode === 'local') form = <form onSubmit={e => { e.preventDefault(); startDemo(name.trim() || 'Demo user', role); }} className="grid gap-4">
    <div><h2 className="display text-[32px]">Open the demo workspace</h2><p className="text-muted">No account needed. Your uploads and settings are saved in this browser only. Connect Supabase to add real sign-in and shared data.</p></div>
    <label className={field}>Your name<input className="input !h-11" id="demo-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sandeep" autoFocus /></label>
    <fieldset className="grid gap-2"><legend className="text-[13px] font-medium mb-1.5">View as</legend>
      <div className="grid grid-cols-3 gap-2">{ROLES.map(r => <button type="button" key={r} onClick={() => setRole(r)} aria-pressed={role === r} className={`rounded-xl border p-3 text-left grid gap-0.5 ${role === r ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong'}`}>
        <b className="text-[13px]">{r}</b><span className="text-[11.5px] text-muted leading-snug">{r === 'Executive' ? 'Reads everything' : r === 'Admin' ? 'Full control' : 'Marketing & web'}</span></button>)}</div>
    </fieldset>
    <button className="btn btn-primary !h-11 justify-center">Enter workspace <ArrowRight size={16} /></button>
  </form>;
  else form = <div className="grid gap-5">
    <div><h2 className="display text-[32px]">{tab === 'in' ? 'Welcome back' : tab === 'up' ? 'Create your account' : 'Reset your password'}</h2>
      <p className="text-muted">{tab === 'in' ? 'Sign in to your analytics workspace.' : tab === 'up' ? 'Your Admin assigns your role after you join.' : 'We’ll email you a link to set a new password.'}</p></div>
    <form onSubmit={run(() => (tab === 'in' ? signIn(email, password) : tab === 'up' ? signUp(email, password, name) : resetPassword(email).then(() => 'Check your inbox for the reset link.')))} className="grid gap-4">
      {tab === 'up' && <label className={field}>Full name<input className="input !h-11" id="su-name" value={name} onChange={e => setName(e.target.value)} required autoComplete="name" /></label>}
      <label className={field}>Work email<input className="input !h-11" id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="you@company.com" /></label>
      {tab !== 'reset' && <label className={field}><span className="flex justify-between">Password{tab === 'in' && <button type="button" className="text-accent text-[12.5px] font-normal" onClick={() => { setTab('reset'); setMsg(null); }}>Forgot?</button>}</span>
        <input className="input !h-11" id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={tab === 'up' ? 10 : 1} autoComplete={tab === 'up' ? 'new-password' : 'current-password'} />
        {tab === 'up' && <span className="text-[12px] font-normal text-muted">At least 10 characters.</span>}</label>}
      {msg && <p className={`text-[13px] rounded-lg px-3 py-2 ${msg.t === 'err' ? 'bg-bad-soft text-bad' : 'bg-good-soft text-good'}`} role="alert">{msg.s}</p>}
      <button className="btn btn-primary !h-11 justify-center" disabled={busy}>{busy ? 'Please wait…' : tab === 'in' ? 'Sign in' : tab === 'up' ? 'Create account' : 'Send reset link'}</button>
    </form>
    <p className="text-[13px] text-muted text-center">{tab === 'in' ? <>New here? <button className="text-accent font-medium" onClick={() => { setTab('up'); setMsg(null); }}>Create an account</button></> : <button className="text-accent font-medium" onClick={() => { setTab('in'); setMsg(null); }}>Back to sign in</button>}</p>
  </div>;

  return <div className="min-h-full grid lg:grid-cols-[1.05fr_1fr]">
    {story}
    <div className="grid place-items-center py-12" style={{ paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }}>
      <div className="w-full max-w-[400px]">{form}</div>
    </div>
  </div>;
}

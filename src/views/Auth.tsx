import { useState } from 'react';
import { ShieldCheck, ArrowRight, Crown, Eye, Megaphone, Check, Lock } from 'lucide-react';
import { useAuth } from '../state/auth';
import type { Role } from '../lib/types';

export function AuthScreen() {
  const { mode, signIn, signUp, resetPassword, needsMfa, verifyMfa, signInDemo, signOut } = useAuth();
  const [tab, setTab] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState(''), [code, setCode] = useState('');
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
  else if (mode === 'local') form = <form onSubmit={run(async () => signInDemo(email, password))} className="grid gap-4">
    <div><h2 className="display text-[32px]">Sign in</h2><p className="text-muted">Use your work email. You'll choose how you want to work next.</p></div>
    <label className={field}>Email<input className="input !h-11" id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="jsagar@gnanalytica.com" autoFocus /></label>
    <label className={field}>Password<input className="input !h-11" id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" /></label>
    {msg && <p className={`text-[13px] rounded-lg px-3 py-2 ${msg.t === 'err' ? 'bg-bad-soft text-bad' : 'bg-good-soft text-good'}`} role="alert">{msg.s}</p>}
    <button className="btn btn-primary !h-11 justify-center" disabled={busy}>Sign in <ArrowRight size={16} /></button>
    <button type="button" className="text-[13px] text-muted hover:text-ink" onClick={() => { setEmail('jsagar@gnanalytica.com'); setPassword('northwind'); }} id="fill-demo">Use jsagar@gnanalytica.com</button>
    <p className="text-[12px] text-faint text-center">Demo workspace: accounts and uploads stay in this browser.</p>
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

const ROLE_INFO: Record<Role, { icon: typeof Crown; title: string; line: string; sees: string[] }> = {
  Admin: { icon: Crown, title: 'Admin', line: 'Full control of data, people and settings', sees: ['Every folder and report', 'Upload and delete any file', 'Assign roles to the team'] },
  Executive: { icon: Eye, title: 'Executive', line: 'Read everything, change nothing', sees: ['All reports and insights', 'Campaign report and data model', 'No uploads or deletes'] },
  Manager: { icon: Megaphone, title: 'Manager', line: 'Run marketing and web', sees: ['Paid, organic and website data', 'Upload campaign exports', 'Finance and CRM hidden'] },
};

/** Shown right after sign-in: pick the role to work as. Can be changed later from the sidebar. */
export function RolePicker() {
  const { account, allowedRoles, chooseRole, signOut } = useAuth();
  const [pick, setPick] = useState<Role>(allowedRoles.includes('Admin') ? 'Admin' : allowedRoles[0]);
  return <div className="min-h-full grid place-items-center py-12 bg-canvas" style={{ paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }}>
    <div className="w-full max-w-[860px] grid gap-6 rise">
      <div className="grid gap-1.5">
        <p className="text-[12px] uppercase tracking-[.12em] text-faint font-semibold">Signed in as {account?.email}</p>
        <h1 className="display text-[40px] leading-tight">How do you want to work today, {account?.fullName.split(' ')[0]}?</h1>
        <p className="text-muted">Your role decides which sources, reports and actions you see. You can switch any time from the sidebar.</p>
      </div>
      <div className="grid sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Role">
        {(['Admin', 'Executive', 'Manager'] as Role[]).map(r => { const I = ROLE_INFO[r].icon; const ok = allowedRoles.includes(r); const on = pick === r;
          return <button key={r} role="radio" aria-checked={on} disabled={!ok} onClick={() => setPick(r)} id={`role-${r.toLowerCase()}`}
            className={`card !p-5 text-left grid gap-3 content-start transition-colors ${on ? '!border-accent ring-2 ring-accent/30' : ok ? 'hover:!border-line-strong' : 'opacity-50 cursor-not-allowed'}`}>
            <div className="flex items-center justify-between"><span className={`w-10 h-10 rounded-xl grid place-items-center ${on ? 'bg-accent text-accent-ink' : 'bg-accent-soft text-accent'}`}><I size={19} /></span>{on ? <Check size={18} className="text-accent" /> : !ok && <Lock size={15} className="text-faint" />}</div>
            <div><p className="font-semibold text-[16px]">{ROLE_INFO[r].title}</p><p className="text-[13px] text-muted">{ROLE_INFO[r].line}</p></div>
            <ul className="grid gap-1 text-[12.5px] text-muted">{ROLE_INFO[r].sees.map(x => <li key={x} className="flex gap-2"><span className="text-accent">•</span>{x}</li>)}</ul>
            {!ok && <p className="text-[11.5px] text-faint">Ask an Admin for this role.</p>}
          </button>; })}
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <button className="btn btn-primary !h-11 !px-6" onClick={() => chooseRole(pick)} id="role-continue">Continue as {pick} <ArrowRight size={16} /></button>
        <button className="btn btn-ghost" onClick={signOut}>Use a different account</button>
      </div>
    </div>
  </div>;
}

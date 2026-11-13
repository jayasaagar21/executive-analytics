import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck, Users, KeyRound } from 'lucide-react';
import { PageHead, Panel, Toggle, ConfirmButton } from '../components/ui';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { useToast } from '../state/toast';
import { supabase } from '../lib/supabase';
import { NAV } from '../components/Layout';
import { ROLES, type Profile, type Role, type Settings as S } from '../lib/types';

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,280px)] gap-2 sm:gap-6 items-center py-3 border-b border-line last:border-0">
    <div><p className="font-medium text-[13.5px]">{label}</p>{hint && <p className="text-[12.5px] text-muted">{hint}</p>}</div><div className="min-w-0">{children}</div>
  </div>;
}

export function Settings() {
  const { settings, setSettings, store, docs, removeSample } = useData();
  const { user, updateProfile, mode } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user!.fullName), [dept, setDept] = useState(user!.department ?? '');
  const num = (k: keyof S, v: string) => { const n = Number(v); if (isFinite(n) && n >= 0) setSettings({ [k]: n } as Partial<S>); };

  return <>
    <PageHead eyebrow="Settings" title="Settings" sub="Saved automatically." />
    <div className="grid xl:grid-cols-2 gap-5 items-start">
      <Panel title="Profile">
        <div>
          <Row label="Name"><input className="input" id="s-name" value={name} onChange={e => setName(e.target.value)} onBlur={() => name !== user!.fullName && updateProfile({ fullName: name }).then(() => toast('Name updated.'), e => toast(e.message, 'error'))} /></Row>
          <Row label="Department"><select className="input" id="s-dept" value={dept} onChange={e => { setDept(e.target.value); updateProfile({ department: e.target.value }).then(() => toast('Department updated.'), x => toast(x.message, 'error')); }}>
            <option value="">Not set</option>{['Leadership', 'Marketing', 'Finance', 'Operations', 'Sales', 'Engineering'].map(d => <option key={d}>{d}</option>)}</select></Row>
          <Row label="Role" hint={mode === 'cloud' ? 'Only an Admin can change roles.' : 'Demo workspace: sign out to pick another role.'}><span className="chip chip-accent">{user!.role}</span></Row>
          {mode === 'cloud' && <Row label="Email"><span className="text-muted">{user!.email}</span></Row>}
        </div>
      </Panel>

      <Panel title="Display">
        <div>
          <Row label="Theme"><div className="seg">{(['system', 'light', 'dark'] as const).map(t => <button key={t} aria-pressed={settings.theme === t} onClick={() => setSettings({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div></Row>
          <Row label="Open on" hint="The screen you land on after signing in."><select className="input" id="s-landing" value={settings.landing} onChange={e => setSettings({ landing: e.target.value })}>{NAV.filter(n => n.id !== 'settings').map(n => <option key={n.id} value={n.id}>{n.label}</option>)}</select></Row>
          <Row label="Default period"><select className="input" id="s-range" value={settings.range} onChange={e => setSettings({ range: +e.target.value as S['range'] })}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 12 months</option></select></Row>
          <Row label="Currency"><select className="input" id="s-cur" value={settings.currency} onChange={e => setSettings({ currency: e.target.value as S['currency'] })}>{['USD', 'INR', 'EUR', 'GBP'].map(c => <option key={c}>{c}</option>)}</select></Row>
          <Row label="Compact layout" hint="Tighter spacing for more on screen."><Toggle id="s-compact" label="Compact layout" checked={settings.compact} onChange={v => setSettings({ compact: v })} /></Row>
        </div>
      </Panel>

      <Panel title="Business rules" sub="These drive targets, ROI scoring and when an insight fires.">
        <div>
          <Row label="Monthly revenue target"><input className="input num" id="s-target" type="number" min={0} step={1000} value={settings.monthlyTarget} onChange={e => num('monthlyTarget', e.target.value)} /></Row>
          <Row label="ROI benchmark (%)" hint="Channels below this are flagged."><input className="input num" id="s-bench" type="number" min={0} value={settings.roiBenchmark} onChange={e => num('roiBenchmark', e.target.value)} /></Row>
          <Row label="Average order value" hint="Used to estimate revenue when a campaign file has no revenue column. Applies to new uploads."><input className="input num" id="s-aov" type="number" min={0} value={settings.avgOrderValue} onChange={e => num('avgOrderValue', e.target.value)} /></Row>
          <Row label="Anomaly threshold (%)" hint="Traffic changes larger than this become insights."><input className="input num" id="s-anom" type="number" min={5} max={90} value={settings.anomalyThreshold} onChange={e => num('anomalyThreshold', e.target.value)} /></Row>
        </div>
      </Panel>

      {mode === 'cloud' ? <Security /> : <Panel title="Your data" sub="Demo workspace: everything is stored in this browser.">
        <p className="text-[13px] text-muted">{docs.length} files stored here. Connect Supabase (see the README) to add real sign-in, two-step verification, shared data and AI answers from Claude.</p>
        <div className="flex gap-2 flex-wrap">{docs.some(d => d.sample) && <button className="btn" onClick={() => removeSample().then(() => toast('Sample data removed.'))}>Remove sample data</button>}
          <ConfirmButton className="btn btn-danger" confirmLabel="Delete everything?" onConfirm={async () => { for (const d of docs) await store.deleteDocument(d.id); location.reload(); }}>Delete all my files</ConfirmButton></div>
      </Panel>}
      {mode === 'cloud' && user!.role === 'Admin' && <Team />}
    </div>
  </>;
}

function Security() {
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [enrolled, setEnrolled] = useState(false); const [code, setCode] = useState('');
  useEffect(() => { supabase?.auth.mfa.listFactors().then(({ data }) => setEnrolled(!!data?.totp?.some(f => f.status === 'verified'))); }, []);
  const start = async () => { const { data, error } = await supabase!.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator ' + new Date().toISOString().slice(0, 10) }); if (error) return toast(error.message, 'error'); setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret }); };
  const verify = async () => { const { data: ch, error: e1 } = await supabase!.auth.mfa.challenge({ factorId: factor!.id }); if (e1) return toast(e1.message, 'error'); const { error } = await supabase!.auth.mfa.verify({ factorId: factor!.id, challengeId: ch.id, code }); if (error) return toast('That code is not valid. Try the current one.', 'error'); setEnrolled(true); setFactor(null); toast('Two-step verification is on.'); };
  return <Panel title={<span className="flex items-center gap-2"><ShieldCheck size={16} /> Security</span>}>
    <div>
      <Row label="Change password" hint="At least 10 characters."><form className="flex gap-2" onSubmit={async e => { e.preventDefault(); const { error } = await supabase!.auth.updateUser({ password: pw }); if (error) toast(error.message, 'error'); else { toast('Password changed.'); setPw(''); } }}>
        <input className="input" type="password" id="s-pw" minLength={10} value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" /><button className="btn" disabled={pw.length < 10}><KeyRound size={14} /> Save</button></form></Row>
      <Row label="Two-step verification" hint="A code from an authenticator app at every sign-in.">
        {enrolled ? <span className="chip chip-good">On</span> : factor ? <div className="grid gap-2">
          <img src={factor.qr} alt="QR code to scan with your authenticator app" className="w-40 h-40 bg-white rounded-lg p-2" />
          <p className="text-[11.5px] text-muted break-all">Or enter: <span className="font-mono">{factor.secret}</span></p>
          <div className="flex gap-2"><input className="input font-mono" id="s-mfa" inputMode="numeric" placeholder="6-digit code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} /><button className="btn btn-primary" disabled={code.length !== 6} onClick={verify}>Verify</button></div>
        </div> : <button className="btn" onClick={start}>Set up</button>}
      </Row>
    </div>
  </Panel>;
}

function Team() {
  const { store } = useData(); const { user } = useAuth(); const toast = useToast();
  const [team, setTeam] = useState<Profile[]>([]);
  useEffect(() => { store.listTeam?.().then(setTeam).catch(e => toast(e.message, 'error')); }, [store, toast]);
  return <Panel title={<span className="flex items-center gap-2"><Users size={16} /> Team and roles</span>} sub="Executive: reads everything. Manager: Marketing and Website, can upload. Admin: everything.">
    <div className="scroll-x -mx-1"><table className="tbl"><thead><tr><th>Person</th><th>Role</th></tr></thead><tbody>{team.map(p => <tr key={p.id}><td><p className="font-medium">{p.fullName || p.email}</p><p className="text-[12px] text-faint">{p.email}</p></td>
      <td><select className="input !h-8 !w-auto" disabled={p.id === user!.id} value={p.role} aria-label={`Role for ${p.email}`} onChange={async e => { const r = e.target.value as Role; try { await store.setRole!(p.id, r); setTeam(t => t.map(x => (x.id === p.id ? { ...x, role: r } : x))); toast(`${p.fullName || p.email} is now ${r}.`); } catch (x) { toast((x as Error).message, 'error'); } }}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></td></tr>)}</tbody></table></div>
  </Panel>;
}

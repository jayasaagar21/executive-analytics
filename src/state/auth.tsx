import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { Profile, Role } from '../lib/types';
import { cap, inClaude, type DB, type UserCap } from '../lib/claude';

/**
 * Cloud mode: Supabase email + password, optional TOTP two-factor, role read from profiles
 * (set by an Admin, never chosen at sign-in).
 * Local mode: a demo profile kept in this browser so the app works with no backend.
 */
interface AuthCtx {
  mode: 'cloud' | 'team' | 'local';
  /** team mode: the shared store, and whether this person can change anyone's data (Editor/Owner) */
  teamDb: DB | null;
  platformAdmin: boolean;
  avatarUrl?: string;
  refreshRole(): Promise<void>;
  user: Profile | null;
  loading: boolean;
  needsMfa: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, fullName: string): Promise<string>;
  resetPassword(email: string): Promise<void>;
  verifyMfa(code: string): Promise<void>;
  /** demo mode: plain email + password sign-in kept in this browser */
  signInDemo(email: string, password: string): void;
  /** signed in, role not picked yet */
  needsRole: boolean;
  allowedRoles: Role[];
  account: Profile | null;
  chooseRole(r: Role): void;
  switchRole(): void;
  updateProfile(p: Partial<Pick<Profile, 'fullName' | 'department'>>): Promise<void>;
  signOut(): Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => { const c = useContext(Ctx); if (!c) throw new Error('AuthProvider missing'); return c; };

const LS = 'ea.demoAccount', LR = 'ea.viewRole';
const readDemo = (): Profile | null => { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } };
const readRole = (): Role | null => { try { const r = localStorage.getItem(LR); return r === 'Admin' || r === 'Executive' || r === 'Manager' ? r : null; } catch { return null; } };
const nameFrom = (email: string) => email.split('@')[0].split(/[._-]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ') || 'User';
const friendly = (m: string) => /invalid login/i.test(m) ? 'Email or password is wrong.' : /email not confirmed/i.test(m) ? 'Confirm your email first: check your inbox for the link.' : /rate limit/i.test(m) ? 'Too many attempts. Wait a minute and try again.' : m;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'cloud' | 'team' | 'local'>(supabase ? 'cloud' : 'local');
  // account = who signed in (role = the most they may see); viewRole = the role picked after sign-in
  const [user, setUser] = useState<Profile | null>(!supabase && !inClaude() ? readDemo() : null);
  const [viewRole, setViewRole] = useState<Role | null>(readRole);
  const [loading, setLoading] = useState(!!supabase || inClaude());
  const [needsMfa, setNeedsMfa] = useState(false);
  const [teamDb, setTeamDb] = useState<DB | null>(null);
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string>();

  /** Inside Claude: identity comes from the viewer's Claude account; data is shared through the artifact's store. */
  const loadTeam = async () => {
    const [u, db] = await Promise.all([cap<UserCap>('user'), cap<DB>('db')]);
    const me = u ? await u.me() : null;
    if (!u || !db || !me?.id) { setMode('local'); setUser(readDemo()); setLoading(false); return; }
    const canWrite = await u.can('data.write');
    const admin = me.isOwner || me.canEdit;
    let roles: Record<string, Role> = {};
    try { const s = await db.doc('team/roles').get(); roles = (s.exists ? (s.data()?.roles as Record<string, Role>) : {}) ?? {}; } catch { /* default roles */ }
    const fallback: Role = admin ? 'Admin' : canWrite === false ? 'Executive' : 'Manager';
    let role = roles[me.id] ?? fallback;
    if (role === 'Admin' && !admin) role = 'Manager';          // Admin needs Editor access to change others' data
    if (canWrite === false && role !== 'Executive') role = 'Executive'; // view-only sharing can't upload
    setTeamDb(db); setPlatformAdmin(admin); setAvatarUrl(me.avatarUrl); setMode('team');
    setUser({ id: me.id, email: me.email ?? '', fullName: me.name || 'Teammate', role }); setViewRole(role);
    setLoading(false);
  };
  useEffect(() => { if (!supabase && inClaude()) loadTeam(); }, []);

  const loadProfile = async (uid: string, email: string) => {
    if (!supabase) return;
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { setNeedsMfa(true); setUser(null); return; }
    setNeedsMfa(false);
    const { data } = await supabase.from('profiles').select('id,email,full_name,role,department').eq('id', uid).maybeSingle();
    setUser({ id: uid, email, fullName: data?.full_name || email.split('@')[0], role: (data?.role as Role) ?? 'Manager', department: data?.department ?? undefined });
  };

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(async ({ data }) => { if (data.session) await loadProfile(data.session.user.id, data.session.user.email ?? ''); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) { setUser(null); setNeedsMfa(false); return; }
      setTimeout(() => loadProfile(session.user.id, session.user.email ?? ''), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const allowedRoles: Role[] = !user ? [] : mode === 'local' || user.role === 'Admin' ? ['Admin', 'Executive', 'Manager'] : [user.role];
  const effRole = viewRole && allowedRoles.includes(viewRole) ? viewRole : allowedRoles.length === 1 ? allowedRoles[0] : null;
  const viewer = user && effRole ? { ...user, role: effRole } : null;
  const api: AuthCtx = {
    mode, user: viewer, account: user, loading, needsMfa, teamDb, platformAdmin, avatarUrl, allowedRoles,
    needsRole: !!user && !effRole,
    chooseRole(r) { setViewRole(r); try { localStorage.setItem(LR, r); } catch { /* ignore */ } },
    switchRole() { if (mode === 'team') return; setViewRole(null); try { localStorage.removeItem(LR); } catch { /* ignore */ } },
    refreshRole: loadTeam,
    async signIn(email, password) {
      if (!supabase) throw new Error('No backend configured.');
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(friendly(error.message));
      await loadProfile(data.user.id, data.user.email ?? email);
    },
    async signUp(email, password, fullName) {
      if (!supabase) throw new Error('No backend configured.');
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName }, emailRedirectTo: location.origin } });
      if (error) throw new Error(friendly(error.message));
      if (data.session) { await loadProfile(data.user!.id, email); return 'Account created.'; }
      return 'Check your email to confirm your account, then sign in.';
    },
    async resetPassword(email) {
      if (!supabase) throw new Error('No backend configured.');
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/#settings' });
      if (error) throw new Error(friendly(error.message));
    },
    async verifyMfa(code) {
      if (!supabase) return;
      const { data: f } = await supabase.auth.mfa.listFactors();
      const factor = f?.totp?.find(x => x.status === 'verified');
      if (!factor) throw new Error('No authenticator is set up for this account.');
      const { data: ch, error: e1 } = await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (e1) throw new Error(e1.message);
      const { error } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.id, code });
      if (error) throw new Error('That code is not valid. Codes change every 30 seconds; try the current one.');
      const { data: s } = await supabase.auth.getSession();
      if (s.session) await loadProfile(s.session.user.id, s.session.user.email ?? '');
    },
    signInDemo(email, password) {
      const e = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Enter a valid email address.');
      if (password.length < 4) throw new Error('Password must be at least 4 characters.');
      const p: Profile = { id: 'demo-' + e.replace(/[^a-z0-9]+/g, '-'), email: e, fullName: nameFrom(e), role: 'Admin' };
      try { localStorage.setItem(LS, JSON.stringify(p)); localStorage.removeItem(LR); } catch { /* private mode: session only */ }
      setViewRole(null); setUser(p);
    },
    async updateProfile(p) {
      if (!user) return;
      const next = { ...user, ...p };
      if (supabase) { const { error } = await supabase.from('profiles').update({ full_name: next.fullName, department: next.department ?? null }).eq('id', user.id); if (error) throw new Error(error.message); }
      else if (mode === 'team') { /* name comes from the Claude account */ }
      else try { localStorage.setItem(LS, JSON.stringify({ ...next, role: user.role })); } catch { /* ignore */ }
      setUser({ ...next, role: user.role });
    },
    async signOut() {
      if (mode === 'team') return;
      if (supabase) await supabase.auth.signOut();
      else try { localStorage.removeItem(LS); } catch { /* ignore */ }
      try { localStorage.removeItem(LR); } catch { /* ignore */ }
      setUser(null); setViewRole(null); setNeedsMfa(false);
    },
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

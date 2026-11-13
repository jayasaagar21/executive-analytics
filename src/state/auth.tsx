import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { Profile, Role } from '../lib/types';

/**
 * Cloud mode: Supabase email + password, optional TOTP two-factor, role read from profiles
 * (set by an Admin, never chosen at sign-in).
 * Local mode: a demo profile kept in this browser so the app works with no backend.
 */
interface AuthCtx {
  mode: 'cloud' | 'local';
  user: Profile | null;
  loading: boolean;
  needsMfa: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, fullName: string): Promise<string>;
  resetPassword(email: string): Promise<void>;
  verifyMfa(code: string): Promise<void>;
  startDemo(fullName: string, role: Role): void;
  updateProfile(p: Partial<Pick<Profile, 'fullName' | 'department'>>): Promise<void>;
  signOut(): Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => { const c = useContext(Ctx); if (!c) throw new Error('AuthProvider missing'); return c; };

const LS = 'ea.demoUser';
const readDemo = (): Profile | null => { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } };
const friendly = (m: string) => /invalid login/i.test(m) ? 'Email or password is wrong.' : /email not confirmed/i.test(m) ? 'Confirm your email first: check your inbox for the link.' : /rate limit/i.test(m) ? 'Too many attempts. Wait a minute and try again.' : m;

export function AuthProvider({ children }: { children: ReactNode }) {
  const mode = supabase ? 'cloud' : 'local';
  const [user, setUser] = useState<Profile | null>(mode === 'local' ? readDemo() : null);
  const [loading, setLoading] = useState(mode === 'cloud');
  const [needsMfa, setNeedsMfa] = useState(false);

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

  const api: AuthCtx = {
    mode, user, loading, needsMfa,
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
    startDemo(fullName, role) {
      const p: Profile = { id: 'demo-' + (fullName.toLowerCase().replace(/\W+/g, '-') || 'user'), email: 'demo@local', fullName: fullName || 'Demo user', role };
      try { localStorage.setItem(LS, JSON.stringify(p)); } catch { /* private mode: session only */ }
      setUser(p);
    },
    async updateProfile(p) {
      if (!user) return;
      const next = { ...user, ...p };
      if (supabase) { const { error } = await supabase.from('profiles').update({ full_name: next.fullName, department: next.department ?? null }).eq('id', user.id); if (error) throw new Error(error.message); }
      else try { localStorage.setItem(LS, JSON.stringify(next)); } catch { /* ignore */ }
      setUser(next);
    },
    async signOut() {
      if (supabase) await supabase.auth.signOut();
      else try { localStorage.removeItem(LS); } catch { /* ignore */ }
      setUser(null); setNeedsMfa(false);
    },
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

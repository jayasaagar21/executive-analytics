import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { VoiceDock } from './Voice';
import { LayoutDashboard, FileBarChart2, LineChart as LineIcon, Lightbulb, FolderOpen, MessageSquareText, Settings as Cog, Search, LogOut, Menu, X, Upload, Database, CornerDownLeft, Repeat2, Megaphone, Network, SlidersHorizontal, ListTodo } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { useFmt } from './ui';

export const NAV = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, hint: 'Where the business stands', group: '' },
  { id: 'reports', label: 'Reports', icon: FileBarChart2, hint: 'Step 1 · every source in full detail', group: '1 · Reporting' },
  { id: 'campaign', label: 'Campaign report', icon: Megaphone, hint: 'Step 1 · paid + organic + analytics, combined', group: '1 · Reporting' },
  { id: 'explore', label: 'Explore', icon: SlidersHorizontal, hint: 'Step 2 · slice by hour, day, week, month', group: '2 · Analytics' },
  { id: 'analytics', label: 'Analytics', icon: LineIcon, hint: 'Step 2 · growth, ROI, forecast', group: '2 · Analytics' },
  { id: 'insights', label: 'Insights', icon: Lightbulb, hint: 'Step 3 · what to do now', group: '3 · Insights' },
  { id: 'actions', label: 'Actions', icon: ListTodo, hint: 'Step 3 · messages, meetings and follow-ups', group: '3 · Insights' },
  { id: 'assistant', label: 'Assistant', icon: MessageSquareText, hint: 'Ask your data', group: 'Ask' },
  { id: 'documents', label: 'Documents', icon: FolderOpen, hint: 'Your uploaded data', group: 'Data' },
  { id: 'datamodel', label: 'Data model', icon: Network, hint: 'How sources connect, and the data checks', group: 'Data' },
  { id: 'settings', label: 'Settings', icon: Cog, hint: 'Targets, AI model, voice, teams', group: 'Data' },
] as const;
export type View = typeof NAV[number]['id'];

const RANGES: [7 | 30 | 90 | 365, string][] = [[7, '7D'], [30, '30D'], [90, '90D'], [365, '12M']];

export function Layout({ view, go, onUpload, children }: { view: View; go: (v: View, anchor?: string) => void; onUpload: () => void; children: ReactNode }) {
  const { user, signOut, mode, avatarUrl, switchRole, allowedRoles } = useAuth();
  const { settings, setSettings, model, visibleDocs } = useData();
  const f = useFmt();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const openActions = (settings.actions ?? []).filter(a => a.status !== 'done').length;
  const live = model.insights.filter(i => i.severity === 'critical' || i.severity === 'warning').length;
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName))) { e.preventDefault(); setPalette(true); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const initials = (user?.fullName || 'U').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

  const rail = <nav className="flex flex-col h-full overflow-y-auto" aria-label="Main">
    <div className="flex items-center gap-2.5 px-4 h-16 shrink-0">
      <div className="w-8 h-8 rounded-lg bg-accent grid place-items-center text-accent-ink"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M4 20V11M10 20V5M16 20v-7M22 20H2" /></svg></div>
      <div className="leading-tight"><p className="font-semibold text-nav-ink text-[14px]">Executive Analytics</p><p className="text-[11px] text-nav-muted">{mode === 'cloud' ? 'Workspace' : mode === 'team' ? 'Team workspace' : 'Demo workspace · this browser'}</p></div>
    </div>
    <div className="grid gap-0.5 px-2.5 mt-2">
      {NAV.map((n, ni) => { const I = n.icon; const on = view === n.id; return <Fragment key={n.id}>{n.group && n.group !== NAV[ni - 1]?.group && <p className="px-3 pt-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[.1em] text-nav-muted/70">{n.group}</p>}<a href={`#${n.id}`} onClick={e => { e.preventDefault(); go(n.id); setOpen(false); }} aria-current={on ? 'page' : undefined}
        className={`group flex items-center gap-3 h-10 px-3 rounded-lg text-[13.5px] transition-colors ${on ? 'bg-nav-active text-nav-ink' : 'text-nav-muted hover:text-nav-ink hover:bg-nav-active/60'}`}>
        <I size={17} strokeWidth={on ? 2.2 : 1.8} className={on ? 'text-accent' : ''} /><span className="flex-1">{n.label}</span>
        {n.id === 'insights' && live > 0 && <span className="text-[11px] font-semibold min-w-5 h-5 px-1.5 grid place-items-center rounded-full bg-bad text-white">{live}</span>}
        {n.id === 'actions' && openActions > 0 && <span className="text-[11px] font-semibold min-w-5 h-5 px-1.5 grid place-items-center rounded-full bg-accent text-accent-ink">{openActions}</span>}
        {n.id === 'documents' && visibleDocs.length > 0 && <span className="text-[11px] text-nav-muted">{visibleDocs.length}</span>}
      </a></Fragment>; })}
    </div>
    <div className="mt-auto p-3">
      <div className="rounded-xl bg-nav-active p-3 grid gap-1 text-[12px]">
        <span className="text-nav-muted flex items-center gap-1.5"><Database size={13} /> Data through</span>
        <span className="text-nav-ink font-medium">{model.has.any ? f.date(model.asOf) : 'No data yet'}</span>
        {model.sampleOnly && <span className="text-[11px] text-[color:var(--target)]">Sample data</span>}
      </div>
      <div className="flex items-center gap-2.5 mt-3 px-1">
        {avatarUrl ? <img src={avatarUrl} alt="" className="w-8 h-8 rounded-full" /> : <div className="w-8 h-8 rounded-full bg-accent-soft text-accent grid place-items-center text-[12px] font-semibold">{initials}</div>}
        <div className="flex-1 min-w-0 leading-tight"><p className="text-nav-ink text-[13px] truncate">{user?.fullName}</p><p className="text-nav-muted text-[11px]">{user?.role}</p></div>
        {mode !== 'team' && allowedRoles.length > 1 && <button onClick={switchRole} className="text-nav-muted hover:text-nav-ink p-1.5" aria-label="Switch role" title="Switch role"><Repeat2 size={16} /></button>}
        {mode !== 'team' && <button onClick={signOut} className="text-nav-muted hover:text-nav-ink p-1.5" aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>}
      </div>
    </div>
  </nav>;

  return <div className="min-h-full lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
    <aside className="hidden lg:block sticky top-0 h-screen bg-nav">{rail}</aside>
    {open && <div className="lg:hidden fixed inset-0 z-50 flex"><div className="w-[264px] bg-nav h-full pt-[env(safe-area-inset-top)]">{rail}</div><button className="flex-1 bg-black/40" aria-label="Close menu" onClick={() => setOpen(false)} /></div>}
    <div className="min-w-0 flex flex-col">
      <header className="sticky z-30 bg-canvas/85 backdrop-blur border-b border-line" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
        <div className="flex items-center gap-2.5 h-14 max-w-[1320px] mx-auto" style={{ paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }}>
          <button className="lg:hidden btn btn-ghost !px-2" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={18} /></button>
          <button onClick={() => setPalette(true)} className="flex items-center gap-2 h-9 px-3 rounded-lg border border-line bg-surface text-faint text-[13px] flex-1 min-w-0 max-w-[340px] hover:border-line-strong">
            <Search size={15} /><span className="flex-1 text-left truncate">Search campaigns, clients, pages…</span><kbd className="hidden sm:inline font-mono text-[11px] border border-line rounded px-1.5">⌘K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <div className="seg hidden sm:inline-flex" role="group" aria-label="Period">{RANGES.map(([v, l]) => <button key={v} aria-pressed={settings.range === v} onClick={() => setSettings({ range: v })}>{l}</button>)}</div>
            <select className="sm:hidden input !h-9 !w-auto" aria-label="Period" value={settings.range} onChange={e => setSettings({ range: +e.target.value as 7 })}>{RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <VoiceDock go={go} onUpload={onUpload} />
            {user?.role !== 'Executive' && <button className="btn btn-primary" onClick={onUpload}><Upload size={15} /><span className="hidden md:inline">Upload</span></button>}
          </div>
        </div>
      </header>
      <main className="flex-1 w-full max-w-[1320px] mx-auto grid gap-5 content-start pt-6 pb-16" style={{ paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }}>{children}</main>
    </div>
    {palette && <Palette close={() => setPalette(false)} go={go} />}
  </div>;
}

/* ── command palette: jump to a screen or to anything in the data ── */
function Palette({ close, go }: { close: () => void; go: (v: View, anchor?: string) => void }) {
  const { model } = useData();
  const [q, setQ] = useState(''); const [i, setI] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && close(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [close]);
  const items = useMemo(() => {
    const out: { label: string; kind: string; view: View; anchor?: string }[] = NAV.map(n => ({ label: n.label, kind: n.hint, view: n.id }));
    model.marketing?.campaigns.forEach(c => out.push({ label: c.name, kind: `Campaign · ${c.platform} · ${c.roi.toFixed(0)}% ROI`, view: 'reports', anchor: 'marketing' }));
    model.marketing?.platforms.forEach(p => out.push({ label: p.name, kind: `Channel · ${p.roi.toFixed(0)}% ROI`, view: 'analytics', anchor: 'roi' }));
    model.finance?.clients.forEach(c => out.push({ label: c.name, kind: `Client · ${Math.round(c.invoiced).toLocaleString()} invoiced`, view: 'reports', anchor: 'finance' }));
    model.web?.pages.forEach(p => out.push({ label: p.name, kind: `Page · ${Math.round(p.sessions).toLocaleString()} sessions`, view: 'reports', anchor: 'website' }));
    model.web?.sources.forEach(p => out.push({ label: p.name, kind: `Traffic source`, view: 'reports', anchor: 'website' }));
    model.customers?.segments.forEach(s => out.push({ label: s.name, kind: `Customer segment · ${(s.churnRate * 100).toFixed(0)}% churn`, view: 'analytics', anchor: 'growth' }));
    model.insights.forEach(x => out.push({ label: x.title, kind: 'Insight', view: 'insights' }));
    const s = q.trim().toLowerCase();
    return (s ? out.filter(x => (x.label + ' ' + x.kind).toLowerCase().includes(s)) : out).slice(0, 9);
  }, [q, model]);
  const pick = (x: typeof items[number]) => { go(x.view, x.anchor); close(); };
  return <div className="fixed inset-0 z-[60] bg-black/40 grid justify-items-center items-start pt-[12vh] px-4" onMouseDown={e => e.target === e.currentTarget && close()}>
    <div className="card rise !p-0 w-full max-w-[560px] overflow-hidden" role="dialog" aria-label="Search">
      <div className="flex items-center gap-2 px-4 border-b border-line"><Search size={16} className="text-faint" />
        <input ref={ref} value={q} onChange={e => { setQ(e.target.value); setI(0); }} placeholder="Jump to a screen, campaign, client or page" className="flex-1 h-12 bg-transparent outline-none" id="palette-q"
          onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(items.length - 1, x + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)); } if (e.key === 'Enter' && items[i]) pick(items[i]); }} />
        <button className="text-faint" onClick={close} aria-label="Close"><X size={16} /></button>
      </div>
      <ul className="py-1.5 max-h-[50vh] overflow-y-auto">
        {items.length === 0 && <li className="px-4 py-6 text-center text-muted text-[13px]">Nothing matches “{q}”.</li>}
        {items.map((x, n) => <li key={x.label + x.kind}><button onMouseEnter={() => setI(n)} onClick={() => pick(x)} className={`w-full text-left px-4 py-2 flex items-center gap-3 ${n === i ? 'bg-sunken' : ''}`}>
          <span className="flex-1 min-w-0"><span className="block truncate text-[13.5px]">{x.label}</span><span className="block truncate text-[12px] text-faint">{x.kind}</span></span>{n === i && <CornerDownLeft size={14} className="text-faint" />}
        </button></li>)}
      </ul>
    </div>
  </div>;
}

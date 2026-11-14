import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './state/auth';
import { DataProvider, useData } from './state/data';
import { ToastProvider } from './state/toast';
import { Layout, NAV, type View } from './components/Layout';
import { UploadModal } from './components/UploadModal';
import { AuthScreen, RolePicker } from './views/Auth';
import { Dashboard } from './views/Dashboard';
import { Reports } from './views/Reports';
import { Analytics } from './views/Analytics';
import { Insights } from './views/Insights';
import { Documents } from './views/Documents';
import { Assistant } from './views/Assistant';
import { Settings } from './views/Settings';
import { CampaignReport } from './views/CampaignReport';
import { DataModel } from './views/DataModel';
import { Explore } from './views/Explore';
import { Actions } from './views/Actions';
import { ActionProvider } from './components/ActionPanel';

const isView = (v: string): v is View => NAV.some(n => n.id === v);

function Workspace() {
  const { settings, loading, error, reload } = useData();
  const [view, setView] = useState<View>(() => { const h = location.hash.slice(1); return isView(h) ? h : 'dashboard'; });
  const [anchor, setAnchor] = useState<string | undefined>();
  const [upload, setUpload] = useState(false);
  const [landed, setLanded] = useState(false);
  useEffect(() => { if (!loading && !landed) { setLanded(true); if (!isView(location.hash.slice(1)) && isView(settings.landing)) setView(settings.landing); } }, [loading, landed, settings.landing]);
  useEffect(() => { const f = () => { const h = location.hash.slice(1); if (isView(h)) setView(h); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const go = useCallback((v: View, a?: string) => { setView(v); setAnchor(a); if (location.hash !== '#' + v) history.pushState(null, '', '#' + v); if (!a) scrollTo({ top: 0 }); }, []);
  const up = () => setUpload(true);
  return <ActionProvider go={go}><Layout view={view} go={go} onUpload={up}>
    {loading ? <div className="grid gap-4">{[0, 1, 2].map(i => <div key={i} className="card h-32 animate-pulse bg-sunken" />)}</div>
      : error ? <div className="card grid gap-2"><p className="font-semibold">Your data didn't load</p><p className="text-muted">{error}</p><button className="btn justify-self-start" onClick={reload}>Try again</button></div>
      : <div key={view} className="grid gap-5 rise">
        {view === 'dashboard' && <Dashboard go={go} onUpload={up} />}
        {view === 'explore' && <Explore go={go} onUpload={up} />}
        {view === 'actions' && <Actions go={go} />}
        {view === 'campaign' && <CampaignReport go={go} onUpload={up} />}
        {view === 'datamodel' && <DataModel go={go} onUpload={up} />}
        {view === 'reports' && <Reports anchor={anchor} onUpload={up} />}
        {view === 'analytics' && <Analytics anchor={anchor} onUpload={up} />}
        {view === 'insights' && <Insights go={go} onUpload={up} />}
        {view === 'documents' && <Documents onUpload={up} />}
        {view === 'assistant' && <Assistant onUpload={up} />}
        {view === 'settings' && <Settings />}
      </div>}
    {upload && <UploadModal onClose={() => setUpload(false)} />}
  </Layout></ActionProvider>;
}

function Gate() {
  const { user, loading, needsRole } = useAuth();
  if (loading) return <div className="min-h-full grid place-items-center text-muted">Loading…</div>;
  if (needsRole) return <RolePicker />;
  if (!user) return <AuthScreen />;
  return <DataProvider key={user.id}><Workspace /></DataProvider>;
}

export default function App() {
  return <ToastProvider><AuthProvider><Gate /></AuthProvider></ToastProvider>;
}

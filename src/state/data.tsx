import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CloudStore, LocalStore, TeamStore, canView, canUpload, type Store } from '../lib/store';
import { buildModel, type Model } from '../lib/analytics';
import { parseFile, type ParseResult } from '../lib/parser';
import { sampleFiles } from '../lib/sample';
import { DEFAULT_SETTINGS, type DocumentRecord, type DocumentType, type Settings } from '../lib/types';
import { supabase } from '../lib/supabase';
import { useAuth } from './auth';

interface DataCtx {
  store: Store;
  docs: DocumentRecord[];
  visibleDocs: DocumentRecord[];
  loading: boolean;
  error: string | null;
  model: Model;
  settings: Settings;
  dismissed: string[];
  setSettings(p: Partial<Settings>): void;
  dismiss(id: string): void;
  restoreInsights(): void;
  addFromFile(file: File, opts: { type: DocumentType | 'auto'; folderId?: string; includeInDashboard: boolean; includeInAssistant: boolean; parsed?: ParseResult; sample?: boolean }): Promise<DocumentRecord>;
  updateDoc(id: string, patch: Partial<Pick<DocumentRecord, 'includeInDashboard' | 'includeInAssistant' | 'folderId'>>): Promise<void>;
  removeDoc(id: string): Promise<void>;
  loadSample(): Promise<void>;
  removeSample(): Promise<void>;
  reload(): Promise<void>;
}
const Ctx = createContext<DataCtx | null>(null);
export const useData = () => { const c = useContext(Ctx); if (!c) throw new Error('DataProvider missing'); return c; };

const FOLDER_FOR: Record<DocumentType, string> = { 'marketing-online': 'marketing-online', 'organic-social': 'marketing-organic', 'website-analytics': 'website', 'search-console': 'website-search', 'financial-invoices': 'financial-invoices', 'customer-data': 'customers' };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, mode, teamDb, platformAdmin } = useAuth();
  const store = useMemo<Store>(() => (supabase ? new CloudStore(user!.id) : mode === 'team' && teamDb ? new TeamStore(teamDb, user!.id, platformAdmin) : new LocalStore(user!.id)), [user!.id, mode, teamDb, platformAdmin]);
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const ready = useRef(false);

  const reload = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [d, st] = await Promise.all([store.listDocuments(), store.loadUserState()]);
      setDocs(d); setSettingsState(st.settings); setDismissed(st.dismissed);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load your data.'); }
    finally { setLoading(false); ready.current = true; }
  }, [store]);
  useEffect(() => { reload(); }, [reload]);

  // team mode: pick up teammates' uploads and deletions live
  useEffect(() => {
    if (!(store instanceof TeamStore)) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = store.watch(() => { clearTimeout(t); t = setTimeout(() => store.listDocuments().then(setDocs).catch(() => {}), 800); });
    return () => { clearTimeout(t); off(); };
  }, [store]);

  // persist settings and dismissed insights (debounced)
  useEffect(() => {
    if (!ready.current) return;
    const t = setTimeout(() => store.saveUserState({ settings, dismissed }).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [settings, dismissed, store]);

  // theme + density
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', settings.theme);
    root.classList.toggle('compact', settings.compact);
  }, [settings.theme, settings.compact]);

  const visibleDocs = useMemo(() => docs.filter(d => canView(user!.role, d.folderId)), [docs, user]);
  // only the settings that change a number rebuild the model; adding an action or switching theme does not
  const calcKey = `${settings.range}|${settings.monthlyTarget}|${settings.avgOrderValue}|${settings.roiBenchmark}|${settings.anomalyThreshold}|${settings.currency}`;
  const model = useMemo(() => buildModel(visibleDocs, settings), [visibleDocs, calcKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const api: DataCtx = {
    store, docs, visibleDocs, loading, error, model, settings, dismissed,
    setSettings: p => setSettingsState(s => ({ ...s, ...p })),
    dismiss: id => setDismissed(d => (d.includes(id) ? d : [...d, id])),
    restoreInsights: () => setDismissed([]),
    async addFromFile(file, o) {
      const parsed = o.parsed ?? await parseFile(file, o.type, settings.avgOrderValue);
      const fp = parsed.meta.quality?.fingerprint; const twin = fp && !o.sample ? docs.find(d => d.documentType === parsed.type && d.meta.quality?.fingerprint === fp) : undefined;
      if (twin) throw new Error(`same data as “${twin.fileName}”, already uploaded. Not added, so nothing is counted twice.`);
      const doc: DocumentRecord = {
        id: uid(), ownerId: user!.id, fileName: file.name, fileSize: file.size, documentType: parsed.type, folderId: o.folderId ?? FOLDER_FOR[parsed.type],
        uploadedAt: new Date().toISOString(), uploadedBy: user!.fullName, status: 'processed', meta: parsed.meta, rows: parsed.rows,
        includeInDashboard: o.includeInDashboard, includeInAssistant: o.includeInAssistant, sample: o.sample,
      };
      const saved = await store.saveDocument(doc, o.sample ? undefined : file);
      setDocs(d => [saved, ...d]);
      return saved;
    },
    async updateDoc(id, patch) { await store.updateDocument(id, patch); setDocs(d => d.map(x => (x.id === id ? { ...x, ...patch } : x))); },
    async removeDoc(id) { await store.deleteDocument(id); setDocs(d => d.filter(x => x.id !== id)); },
    async loadSample() {
      const existing = new Set(docs.filter(d => d.sample).map(d => d.fileName));
      for (const s of sampleFiles()) if (!existing.has(s.file.name) && (mode === 'local' ? canView(user!.role, s.folder) : canUpload(user!.role, s.folder))) await api.addFromFile(s.file, { type: s.type, folderId: s.folder, includeInDashboard: true, includeInAssistant: true, sample: true });
    },
    async removeSample() { const mine = docs.filter(x => x.sample && (user!.role === 'Admin' || x.ownerId === user!.id)); for (const d of mine) { await store.deleteDocument(d.id); } const gone = new Set(mine.map(d => d.id)); setDocs(d => d.filter(x => !gone.has(x.id))); },
    reload,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

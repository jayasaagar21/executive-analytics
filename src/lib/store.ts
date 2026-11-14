/**
 * Persistence. Two interchangeable backends:
 *  - CloudStore: Supabase (Postgres + Storage) with row-level security per user and role.
 *  - LocalStore: IndexedDB in this browser, for the demo workspace and offline use.
 * Everything above this file only sees the Store interface.
 */
import { supabase } from './supabase';
import type { DocumentRecord, Folder, Profile, Role, Row, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';
import type { DB } from './claude';

export interface UserState { settings: Settings; dismissed: string[] }
export interface Store {
  kind: 'cloud' | 'local';
  listDocuments(): Promise<DocumentRecord[]>;
  saveDocument(doc: DocumentRecord, file?: File): Promise<DocumentRecord>;
  updateDocument(id: string, patch: Partial<Pick<DocumentRecord, 'includeInDashboard' | 'includeInAssistant' | 'folderId'>>): Promise<void>;
  deleteDocument(id: string): Promise<void>;
  loadUserState(): Promise<UserState>;
  saveUserState(s: UserState): Promise<void>;
  listTeam?(): Promise<Profile[]>;
  setRole?(userId: string, role: Role): Promise<void>;
}

export const FOLDERS: Folder[] = [
  { id: 'marketing', name: 'Marketing', parentId: null, allowedRoles: ['Executive', 'Admin', 'Manager'], color: 'var(--c1)' },
  { id: 'marketing-online', name: 'Paid campaigns', parentId: 'marketing', allowedRoles: ['Executive', 'Admin', 'Manager'] },
  { id: 'marketing-organic', name: 'Organic social', parentId: 'marketing', allowedRoles: ['Executive', 'Admin', 'Manager'] },
  { id: 'financial', name: 'Finance', parentId: null, allowedRoles: ['Executive', 'Admin'], color: 'var(--c2)' },
  { id: 'financial-invoices', name: 'Invoices', parentId: 'financial', allowedRoles: ['Executive', 'Admin'] },
  { id: 'website', name: 'Website', parentId: null, allowedRoles: ['Executive', 'Admin', 'Manager'], color: 'var(--c3)' },
  { id: 'website-search', name: 'Search Console', parentId: 'website', allowedRoles: ['Executive', 'Admin', 'Manager'] },
  { id: 'customers', name: 'Customers', parentId: null, allowedRoles: ['Executive', 'Admin'], color: 'var(--c4)' },
];
export const canView = (role: Role, folderId: string) => (FOLDERS.find(f => f.id === folderId)?.allowedRoles ?? ['Admin']).includes(role);
export const canUpload = (role: Role, folderId: string) => role !== 'Executive' && canView(role, folderId);
export const canDelete = (role: Role, doc: DocumentRecord, userId: string) => role === 'Admin' || doc.ownerId === userId;

/* ───────────── local (IndexedDB) ───────────── */
function idb(): Promise<IDBDatabase | null> {
  return new Promise(res => {
    try {
      const rq = indexedDB.open('executive-analytics', 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('docs', { keyPath: 'id' }); rq.result.createObjectStore('kv'); };
      rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); rq.onblocked = () => res(null);
    } catch { res(null); }
  });
}
function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { const r = fn(db.transaction(store, mode).objectStore(store)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export class LocalStore implements Store {
  kind = 'local' as const;
  private dbp = idb();
  private mem = { docs: new Map<string, DocumentRecord>(), kv: new Map<string, unknown>() };
  constructor(private userId: string) {}
  private async db() { return this.dbp; }
  async listDocuments() {
    const db = await this.db();
    const all = db ? await tx<DocumentRecord[]>(db, 'docs', 'readonly', s => s.getAll()) : [...this.mem.docs.values()];
    return all.filter(d => d.ownerId === this.userId).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }
  async saveDocument(doc: DocumentRecord) { const db = await this.db(); if (db) await tx(db, 'docs', 'readwrite', s => s.put(doc)); else this.mem.docs.set(doc.id, doc); return doc; }
  async updateDocument(id: string, patch: Partial<DocumentRecord>) {
    const db = await this.db(); const cur = db ? await tx<DocumentRecord>(db, 'docs', 'readonly', s => s.get(id)) : this.mem.docs.get(id);
    if (cur) await this.saveDocument({ ...cur, ...patch });
  }
  async deleteDocument(id: string) { const db = await this.db(); if (db) await tx(db, 'docs', 'readwrite', s => s.delete(id)); else this.mem.docs.delete(id); }
  async loadUserState(): Promise<UserState> {
    const db = await this.db(); const v = (db ? await tx<UserState | undefined>(db, 'kv', 'readonly', s => s.get('user:' + this.userId)) : this.mem.kv.get('user:' + this.userId)) as UserState | undefined;
    return { settings: { ...DEFAULT_SETTINGS, ...(v?.settings ?? {}) }, dismissed: v?.dismissed ?? [] };
  }
  async saveUserState(st: UserState) { const db = await this.db(); if (db) await tx(db, 'kv', 'readwrite', s => s.put(st, 'user:' + this.userId)); else this.mem.kv.set('user:' + this.userId, st); }
}

/* ───────────── cloud (Supabase) ───────────── */
const CHUNK = 500;
type DocRow = { id: string; owner_id: string; file_name: string; file_size: number; document_type: DocumentRecord['documentType']; folder_id: string; uploaded_at: string; uploaded_by: string; status: 'processed' | 'error'; metadata: DocumentRecord['meta']; include_in_dashboard: boolean; include_in_assistant: boolean; is_sample: boolean; storage_path: string | null };

export class CloudStore implements Store {
  kind = 'cloud' as const;
  constructor(private userId: string) {}
  private get sb() { if (!supabase) throw new Error('Supabase is not configured'); return supabase; }
  async listDocuments() {
    const { data, error } = await this.sb.from('documents').select('id,owner_id,file_name,file_size,document_type,folder_id,uploaded_at,uploaded_by,status,metadata,include_in_dashboard,include_in_assistant,is_sample,storage_path').order('uploaded_at', { ascending: false });
    if (error) throw new Error(`Couldn't load documents: ${error.message}`);
    const docs = (data as DocRow[]) ?? [];
    if (!docs.length) return [];
    const ids = docs.map(d => d.id);
    const chunks: { document_id: string; row_index: number; row_data: Row[] }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: part, error: e2 } = await this.sb.from('document_data').select('document_id,row_index,row_data').in('document_id', ids).order('row_index').range(from, from + 999);
      if (e2) throw new Error(`Couldn't load document rows: ${e2.message}`);
      chunks.push(...(part ?? [])); if (!part || part.length < 1000) break;
    }
    const rows = new Map<string, Row[]>();
    for (const c of chunks) { const a = rows.get(c.document_id) ?? []; a.push(...c.row_data); rows.set(c.document_id, a); }
    return docs.map(d => ({ id: d.id, ownerId: d.owner_id, fileName: d.file_name, fileSize: d.file_size, documentType: d.document_type, folderId: d.folder_id, uploadedAt: d.uploaded_at, uploadedBy: d.uploaded_by, status: d.status, meta: d.metadata, rows: rows.get(d.id) ?? [], includeInDashboard: d.include_in_dashboard, includeInAssistant: d.include_in_assistant, sample: d.is_sample }));
  }
  async saveDocument(doc: DocumentRecord, file?: File) {
    let storage_path: string | null = null;
    if (file) {
      storage_path = `${this.userId}/${doc.id}/${file.name.replace(/[^\w.\-]+/g, '_')}`;
      const up = await this.sb.storage.from('documents').upload(storage_path, file, { upsert: false });
      if (up.error) storage_path = null; // the parsed rows are what matter; keep going without the original
    }
    const { error } = await this.sb.from('documents').insert({ id: doc.id, file_name: doc.fileName, file_type: file?.type || 'text/csv', file_size: doc.fileSize, document_type: doc.documentType, folder_id: doc.folderId, uploaded_by: doc.uploadedBy, status: doc.status, row_count: doc.meta.rowCount, metadata: doc.meta, include_in_dashboard: doc.includeInDashboard, include_in_assistant: doc.includeInAssistant, is_sample: !!doc.sample, storage_path: storage_path ?? '' });
    if (error) throw new Error(error.message.includes('row-level security') ? 'Your role is not allowed to upload to this folder.' : `Couldn't save the document: ${error.message}`);
    const recs = []; for (let i = 0; i < doc.rows.length; i += CHUNK) recs.push({ document_id: doc.id, row_index: i / CHUNK, row_data: doc.rows.slice(i, i + CHUNK) });
    for (let i = 0; i < recs.length; i += 20) { const { error: e2 } = await this.sb.from('document_data').insert(recs.slice(i, i + 20)); if (e2) { await this.sb.from('documents').delete().eq('id', doc.id); throw new Error(`Couldn't save the rows: ${e2.message}`); } }
    return { ...doc, ownerId: this.userId };
  }
  async updateDocument(id: string, patch: Partial<DocumentRecord>) {
    const row: Record<string, unknown> = {};
    if (patch.includeInDashboard !== undefined) row.include_in_dashboard = patch.includeInDashboard;
    if (patch.includeInAssistant !== undefined) row.include_in_assistant = patch.includeInAssistant;
    if (patch.folderId !== undefined) row.folder_id = patch.folderId;
    const { error } = await this.sb.from('documents').update(row).eq('id', id); if (error) throw new Error(error.message);
  }
  async deleteDocument(id: string) {
    const { data } = await this.sb.from('documents').select('storage_path').eq('id', id).maybeSingle();
    const { error } = await this.sb.from('documents').delete().eq('id', id);
    if (error) throw new Error(error.message.includes('row-level security') ? 'Only the uploader or an Admin can delete this document.' : error.message);
    if (data?.storage_path) await this.sb.storage.from('documents').remove([data.storage_path]);
  }
  async loadUserState(): Promise<UserState> {
    const { data } = await this.sb.from('user_settings').select('settings,dismissed').eq('user_id', this.userId).maybeSingle();
    return { settings: { ...DEFAULT_SETTINGS, ...((data?.settings as Partial<Settings>) ?? {}) }, dismissed: (data?.dismissed as string[]) ?? [] };
  }
  async saveUserState(s: UserState) { await this.sb.from('user_settings').upsert({ user_id: this.userId, settings: s.settings, dismissed: s.dismissed, updated_at: new Date().toISOString() }); }
  async listTeam() {
    const { data, error } = await this.sb.from('profiles').select('id,email,full_name,role,department').order('created_at');
    if (error) throw new Error(error.message);
    return (data ?? []).map(p => ({ id: p.id, email: p.email, fullName: p.full_name, role: p.role, department: p.department }));
  }
  async setRole(userId: string, role: Role) { const { error } = await this.sb.from('profiles').update({ role }).eq('id', userId); if (error) throw new Error(error.message.includes('row-level') ? 'Only Admins can change roles.' : error.message); }
}

/* ───────────── team (Claude artifact storage) ───────────── */

/** Shared across the team; everything else in Settings is personal. */
export const BUSINESS_KEYS = ['monthlyTarget', 'avgOrderValue', 'roiBenchmark', 'anomalyThreshold', 'currency', 'teams', 'actions'] as const;
const CHUNK_BYTES = 180_000; // stay well under the 256 KiB document limit
type IndexEntry = Omit<DocumentRecord, 'rows'> & { chunks: number };

/**
 * Layout:
 *   uploads/<uid>                          index of that person's files (metadata only)
 *   uploads/<uid>/files/<docId>/rows/<n>   row chunks
 *   team/roles     { roles: { <uid>: Role } }      written by Editors/Owner only
 *   team/settings  shared business rules            written by Editors/Owner only
 *   data/users/<uid>/state/main            personal settings (private)
 * Access rules (declared at publish): everyone reads uploads; each Contributor
 * writes only uploads/<their id>; Editors/Owner can change anyone's.
 */
export class TeamStore implements Store {
  kind = 'cloud' as const;
  constructor(private db: DB, private userId: string, private isAdmin: boolean) {}
  private idx(uid: string) { return this.db.doc(`uploads/${uid}`); }
  private rows(uid: string, id: string) { return this.db.collection(`uploads/${uid}/files/${id}/rows`); }
  private async readIndex(uid: string): Promise<IndexEntry[]> { const s = await this.idx(uid).get(); return s.exists ? ((s.data()?.files as IndexEntry[]) ?? []) : []; }
  private writeIndex(uid: string, files: IndexEntry[]) { return this.idx(uid).set({ files, updatedAt: new Date().toISOString() }); }

  async listDocuments() {
    const owners = await this.db.collection('uploads').get();
    const all: DocumentRecord[] = [];
    await Promise.all(owners.docs.filter(d => d.exists).map(async o => {
      const files = (o.data()?.files as IndexEntry[]) ?? [];
      await Promise.all(files.map(async f => {
        const chunks = await this.rows(o.id, f.id).get();
        const rows = chunks.docs.filter(c => c.exists).sort((a, b) => a.id.localeCompare(b.id)).flatMap(c => (c.data()?.rows as Row[]) ?? []);
        const { chunks: _n, ...meta } = f; void _n;
        all.push({ ...meta, ownerId: o.id, rows });
      }));
    }));
    return all.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }
  async saveDocument(doc: DocumentRecord) {
    const chunks: Row[][] = []; let cur: Row[] = [], size = 0;
    for (const r of doc.rows) { const b = JSON.stringify(r).length + 1; if (size + b > CHUNK_BYTES && cur.length) { chunks.push(cur); cur = []; size = 0; } cur.push(r); size += b; }
    if (cur.length) chunks.push(cur);
    const col = this.rows(this.userId, doc.id);
    try {
      for (let i = 0; i < chunks.length; i++) await col.doc(String(i).padStart(4, '0')).set({ rows: chunks[i] });
      const { rows: _r, ...meta } = doc; void _r;
      const files = await this.readIndex(this.userId);
      await this.writeIndex(this.userId, [{ ...meta, ownerId: this.userId, chunks: chunks.length }, ...files]);
    } catch (e) { throw new Error(teamError(e, 'save the file')); }
    return { ...doc, ownerId: this.userId };
  }
  private async findOwner(id: string) {
    const owners = await this.db.collection('uploads').get();
    for (const o of owners.docs) if (((o.data()?.files as IndexEntry[]) ?? []).some(f => f.id === id)) return o.id;
    return null;
  }
  async updateDocument(id: string, patch: Partial<DocumentRecord>) {
    const owner = await this.findOwner(id); if (!owner) return;
    if (owner !== this.userId && !this.isAdmin) throw new Error('Only the person who uploaded this file, or an Admin, can change it.');
    const files = await this.readIndex(owner);
    try { await this.writeIndex(owner, files.map(f => (f.id === id ? { ...f, ...patch } : f))); } catch (e) { throw new Error(teamError(e, 'update the file')); }
  }
  async deleteDocument(id: string) {
    const owner = await this.findOwner(id); if (!owner) return;
    if (owner !== this.userId && !this.isAdmin) throw new Error('Only the person who uploaded this file, or an Admin, can delete it.');
    try {
      const files = await this.readIndex(owner);
      await this.writeIndex(owner, files.filter(f => f.id !== id));
      const chunks = await this.rows(owner, id).get();
      for (const c of chunks.docs) await this.rows(owner, id).doc(c.id).delete();
    } catch (e) { throw new Error(teamError(e, 'delete the file')); }
  }
  async loadUserState(): Promise<UserState> {
    const [mine, team] = await Promise.all([this.db.doc(`data/users/${this.userId}/state/main`).get().catch(() => null), this.db.doc('team/settings').get().catch(() => null)]);
    const personal = (mine?.exists ? mine.data() : undefined) as { settings?: Partial<Settings>; dismissed?: string[] } | undefined;
    const shared = (team?.exists ? team.data() : {}) as Partial<Settings>;
    return { settings: { ...DEFAULT_SETTINGS, ...(personal?.settings ?? {}), ...pick(shared) }, dismissed: personal?.dismissed ?? [] };
  }
  private lastShared = '';
  async saveUserState(s: UserState) {
    const personal = Object.fromEntries(Object.entries(s.settings).filter(([k]) => !(BUSINESS_KEYS as readonly string[]).includes(k)));
    await this.db.doc(`data/users/${this.userId}/state/main`).set({ settings: personal, dismissed: s.dismissed }).catch(() => {});
    const shared = JSON.stringify(pick(s.settings));
    if (this.isAdmin && shared !== this.lastShared) { this.lastShared = shared; await this.db.doc('team/settings').set(JSON.parse(shared)).catch(() => {}); }
  }
  /** Calls back whenever anyone's upload index changes. */
  watch(cb: () => void) {
    let first = true;
    return this.db.collection('uploads').onSnapshot(() => { if (first) { first = false; return; } cb(); }, () => {});
  }
  async getRoles(): Promise<Record<string, Role>> { const s = await this.db.doc('team/roles').get(); return (s.exists ? (s.data()?.roles as Record<string, Role>) : {}) ?? {}; }
  async setRole(userId: string, role: Role) { const roles = await this.getRoles(); try { await this.db.doc('team/roles').set({ roles: { ...roles, [userId]: role } }); } catch (e) { throw new Error(teamError(e, 'change roles')); } }
}
const pick = (s: Partial<Settings>) => Object.fromEntries(BUSINESS_KEYS.filter(k => s[k] !== undefined).map(k => [k, s[k]])) as Partial<Settings>;
function teamError(e: unknown, what: string) {
  const code = (e as { code?: string })?.code;
  if (code === 'invalid_argument') return `You don't have permission to ${what}. Ask the page owner to share it with you as a Contributor or Editor.`;
  if (code === 'quota_exceeded') return `The team workspace is full, so I couldn't ${what}. Delete older files and try again.`;
  if (code === 'resource_exhausted') return `Too many changes at once. Wait a few seconds and try again.`;
  return `Couldn't ${what}. ${(e as { message?: string })?.message ?? ''}`.trim();
}

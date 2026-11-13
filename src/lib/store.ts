/**
 * Persistence. Two interchangeable backends:
 *  - CloudStore: Supabase (Postgres + Storage) with row-level security per user and role.
 *  - LocalStore: IndexedDB in this browser, for the demo workspace and offline use.
 * Everything above this file only sees the Store interface.
 */
import { supabase } from './supabase';
import type { DocumentRecord, Folder, Profile, Role, Row, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';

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
  { id: 'marketing-online', name: 'Online campaigns', parentId: 'marketing', allowedRoles: ['Executive', 'Admin', 'Manager'] },
  { id: 'financial', name: 'Finance', parentId: null, allowedRoles: ['Executive', 'Admin'], color: 'var(--c2)' },
  { id: 'financial-invoices', name: 'Invoices', parentId: 'financial', allowedRoles: ['Executive', 'Admin'] },
  { id: 'website', name: 'Website', parentId: null, allowedRoles: ['Executive', 'Admin', 'Manager'], color: 'var(--c3)' },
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

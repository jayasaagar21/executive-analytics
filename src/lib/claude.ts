/**
 * Bridge to the Claude artifact runtime (window.claude). When the app is
 * published as a Claude artifact, it uses:
 *   user      → who is viewing (no separate sign-in)
 *   db        → shared team storage
 *   sample    → Claude answers in the assistant
 *   downloads → saving exports and templates
 * Outside Claude every call resolves null and the app falls back.
 */
type Use = (name: string) => Promise<unknown>;
const rt = () => (window as unknown as { claude?: { use?: Use } }).claude;
export const inClaude = () => typeof rt()?.use === 'function';
const cache = new Map<string, Promise<unknown>>();
export function cap<T>(name: string): Promise<T | null> {
  if (!inClaude()) return Promise.resolve(null);
  if (!cache.has(name)) cache.set(name, rt()!.use!(name).then(x => x ?? null, () => null));
  return cache.get(name) as Promise<T | null>;
}

/* minimal shapes of the capabilities we call */
export interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined }
export interface QSnap { docs: Snap[] }
export interface DocRef { get(): Promise<Snap>; set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void>; onSnapshot(n: (s: Snap) => void, e?: (x: unknown) => void): () => void }
export interface ColRef { get(): Promise<QSnap>; doc(id?: string): DocRef; onSnapshot(n: (s: QSnap) => void, e?: (x: unknown) => void): () => void }
export interface DB { doc(p: string): DocRef; collection(p: string): ColRef }
export interface Viewer { id: string | null; name: string; avatarUrl: string; color: string; email: string | null; isOwner: boolean; canEdit: boolean }
export interface UserCap { me(): Promise<Viewer>; can(c: string): Promise<boolean | null>; profiles(ids: string[]): Promise<Record<string, { id: string; name: string; avatarUrl: string; isMe: boolean }>>; search(q: string): Promise<{ id: string; name: string; avatarUrl: string }[]> }

/** Save a file for the viewer: the downloads capability inside Claude, a normal download elsewhere. */
export async function saveFile(filename: string, data: Blob | string): Promise<boolean> {
  const dl = await cap<{ save(r: { filename: string; data: Blob | string }): Promise<{ status: string }> }>('downloads');
  if (dl) { try { await dl.save({ filename, data }); return true; } catch { return false; } }
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/csv' }) : data;
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return true;
}

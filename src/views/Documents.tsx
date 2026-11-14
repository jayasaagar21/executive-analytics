import { useMemo, useState } from 'react';
import { Folder as FolderIcon, Lock, Upload, FileSpreadsheet, Eye, Download, Search, FlaskConical, Trash2 } from 'lucide-react';
import { ConfirmButton, Empty, Modal, PageHead, Toggle, useFmt } from '../components/ui';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { useToast } from '../state/toast';
import { FOLDERS, canDelete, canView } from '../lib/store';
import { DOC_TYPES, type DocumentRecord } from '../lib/types';
import { exportRows } from '../lib/parser';

export function Documents({ onUpload }: { onUpload: () => void }) {
  const { docs, updateDoc, removeDoc, loadSample, removeSample } = useData();
  const { user, mode } = useAuth();
  const toast = useToast();
  const f = useFmt();
  const [folder, setFolder] = useState<string>('all');
  const [q, setQ] = useState('');
  const [preview, setPreview] = useState<DocumentRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const visible = docs.filter(d => canView(user!.role, d.folderId));
  const inFolder = (d: DocumentRecord, id: string) => d.folderId === id || FOLDERS.find(x => x.id === d.folderId)?.parentId === id;
  const list = useMemo(() => visible.filter(d => (folder === 'all' || inFolder(d, folder)) && (!q || d.fileName.toLowerCase().includes(q.toLowerCase()))), [visible, folder, q]);
  const hasSample = docs.some(d => d.sample);
  const typeLabel = (t: string) => DOC_TYPES.find(d => d.id === t)?.label ?? t;
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { setBusy(true); await fn(); toast(ok); } catch (e) { toast(e instanceof Error ? e.message : 'That did not work.', 'error'); } finally { setBusy(false); } };

  return <>
    <PageHead eyebrow="Documents" title="Your data" sub="Every chart, insight and assistant answer is computed from these files. Turn a file off to leave it out without deleting it."
      right={<div className="flex gap-2 flex-wrap">
        {user!.role === 'Executive' && mode !== 'local' ? null : hasSample ? <button className="btn" disabled={busy} onClick={() => act(removeSample, 'Sample data removed.')}><Trash2 size={15} /> Remove sample</button> : <button className="btn" disabled={busy} onClick={() => act(loadSample, 'Sample workspace loaded.')}><FlaskConical size={15} /> Load sample</button>}
        {user!.role !== 'Executive' && <button className="btn btn-primary" onClick={onUpload}><Upload size={15} /> Upload</button>}
      </div>} />
    <div className="grid lg:grid-cols-[230px_minmax(0,1fr)] gap-5 items-start">
      <aside className="card !p-2.5 grid gap-0.5" aria-label="Folders">
        <button onClick={() => setFolder('all')} className={`flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13px] ${folder === 'all' ? 'bg-accent-soft text-ink font-medium' : 'hover:bg-sunken'}`}><FolderIcon size={15} className="text-muted" /><span className="flex-1 text-left">All documents</span><span className="text-faint text-[12px]">{visible.length}</span></button>
        {FOLDERS.map(fd => { const ok = canView(user!.role, fd.id); const n = visible.filter(d => inFolder(d, fd.id)).length;
          return <button key={fd.id} disabled={!ok} onClick={() => setFolder(fd.id)} title={ok ? '' : `Your role (${user!.role}) can't open this folder`}
            className={`flex items-center gap-2.5 h-9 rounded-lg text-[13px] ${fd.parentId ? 'pl-8 pr-2.5' : 'px-2.5'} ${folder === fd.id ? 'bg-accent-soft font-medium' : ok ? 'hover:bg-sunken' : 'opacity-45 cursor-not-allowed'}`}>
            {ok ? <FolderIcon size={15} style={{ color: fd.color ?? 'var(--faint)' }} /> : <Lock size={14} className="text-faint" />}<span className="flex-1 text-left truncate">{fd.name}</span>{ok && <span className="text-faint text-[12px]">{n}</span>}</button>; })}
        <p className="text-[11.5px] text-faint px-2.5 pt-2 border-t border-line mt-1.5">{user!.role === 'Admin' ? 'Admins see every folder.' : user!.role === 'Executive' ? 'Executives can read every folder but not upload.' : 'Managers see Marketing and Website.'}{mode === 'team' ? ' Files are shared with everyone who can open this page.' : ''}</p>
      </aside>

      <section className="card !p-0 min-w-0 overflow-hidden">
        <div className="flex items-center gap-2 px-4 h-14 border-b border-line">
          <Search size={15} className="text-faint" /><input className="flex-1 bg-transparent outline-none text-[13.5px]" placeholder="Filter by file name" value={q} onChange={e => setQ(e.target.value)} id="doc-filter" aria-label="Filter documents" />
        </div>
        {list.length === 0 ? <Empty icon={<FileSpreadsheet size={20} />} title={visible.length ? 'No files match' : 'No documents yet'} body={visible.length ? 'Try another folder or clear the filter.' : 'Upload Excel or CSV files, or load the sample workspace to see how it works.'} /> :
          <div className="scroll-x"><table className="tbl min-w-[760px]"><thead><tr><th>File</th><th>Type</th><th className="r">Rows</th><th>Covers</th><th>Added</th><th className="text-center">Dashboards</th><th className="text-center">Assistant</th><th></th></tr></thead>
            <tbody>{list.map(d => <tr key={d.id}>
              <td><div className="flex items-center gap-2.5 min-w-0"><FileSpreadsheet size={17} className="text-accent shrink-0" /><div className="min-w-0"><p className="font-medium truncate max-w-[260px]">{d.fileName}</p><p className="text-[11.5px] text-faint">{(d.fileSize / 1024).toFixed(0)} KB · {d.uploadedBy}{d.sample && <span className="chip chip-warn !h-[18px] ml-1.5">sample</span>}</p></div></div></td>
              <td className="text-muted whitespace-nowrap">{typeLabel(d.documentType)}</td>
              <td className="r">{d.meta.rowCount.toLocaleString()}</td>
              <td className="text-muted text-[12.5px] whitespace-nowrap">{d.meta.dateRange ? `${f.date(d.meta.dateRange.start)} – ${f.date(d.meta.dateRange.end)}` : '–'}</td>
              <td className="text-muted text-[12.5px] whitespace-nowrap">{f.date(d.uploadedAt)}</td>
              <td><div className="grid place-items-center"><Toggle id={`dash-${d.id}`} label={`Use ${d.fileName} in dashboards`} checked={d.includeInDashboard} onChange={v => act(() => updateDoc(d.id, { includeInDashboard: v }), v ? 'Included in dashboards.' : 'Left out of dashboards.')} /></div></td>
              <td><div className="grid place-items-center"><Toggle id={`as-${d.id}`} label={`Let the assistant use ${d.fileName}`} checked={d.includeInAssistant} onChange={v => act(() => updateDoc(d.id, { includeInAssistant: v }), v ? 'The assistant can use this file.' : 'The assistant will ignore this file.')} /></div></td>
              <td><div className="flex justify-end gap-0.5">
                <button className="btn btn-ghost !h-8 !px-2" onClick={() => setPreview(d)} aria-label={`Preview ${d.fileName}`} title="Preview"><Eye size={15} /></button>
                <button className="btn btn-ghost !h-8 !px-2" onClick={() => exportRows(d.rows, d.fileName)} aria-label={`Download ${d.fileName}`} title="Download cleaned data"><Download size={15} /></button>
                {canDelete(user!.role, d, user!.id) && <ConfirmButton className="btn btn-ghost btn-danger !h-8 !px-2" confirmLabel="Delete?" onConfirm={() => act(() => removeDoc(d.id), `${d.fileName} deleted.`)}><Trash2 size={15} /></ConfirmButton>}
              </div></td>
            </tr>)}</tbody></table></div>}
      </section>
    </div>
    {preview && <Modal title={preview.fileName} onClose={() => setPreview(null)} width={900}>
      <p className="text-[12.5px] text-muted mb-3">{preview.meta.rowCount.toLocaleString()} rows · mapped columns: {preview.meta.mapped.join(', ')}. Showing the first 50 cleaned rows.</p>
      <div className="scroll-x"><table className="tbl"><thead><tr>{Object.keys(preview.rows[0] ?? {}).map(k => <th key={k}>{k}</th>)}</tr></thead>
        <tbody>{preview.rows.slice(0, 50).map((r, i) => <tr key={i}>{Object.keys(preview.rows[0]).map(k => <td key={k} className={typeof r[k] === 'number' ? 'r' : ''}>{r[k] === null ? '–' : typeof r[k] === 'number' ? (r[k] as number).toLocaleString() : String(r[k])}</td>)}</tr>)}</tbody></table></div>
    </Modal>}
  </>;
}

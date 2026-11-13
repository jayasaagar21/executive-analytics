import { useRef, useState } from 'react';
import { UploadCloud, FileSpreadsheet, AlertTriangle, CheckCircle2, X, Download } from 'lucide-react';
import { Modal, Toggle } from './ui';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { useToast } from '../state/toast';
import { parseFile, type ParseResult } from '../lib/parser';
import { canUpload, FOLDERS } from '../lib/store';
import { DOC_TYPES, type DocumentType } from '../lib/types';
import { TEMPLATES } from '../lib/sample';

interface Item { file: File; type: DocumentType | 'auto'; parsed?: ParseResult; error?: string; busy: boolean; folderId?: string }
const MAX = 50 * 1024 * 1024;

export function UploadModal({ onClose }: { onClose: () => void }) {
  const { addFromFile, settings } = useData();
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [dash, setDash] = useState(true), [assist, setAssist] = useState(true), [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const analyse = async (file: File, type: DocumentType | 'auto', idx: number) => {
    setItems(xs => xs.map((x, i) => (i === idx ? { ...x, busy: true, error: undefined } : x)));
    try { const parsed = await parseFile(file, type, settings.avgOrderValue); setItems(xs => xs.map((x, i) => (i === idx ? { ...x, parsed, busy: false, folderId: DOC_TYPES.find(d => d.id === parsed.type)!.folder } : x))); }
    catch (e) { setItems(xs => xs.map((x, i) => (i === idx ? { ...x, parsed: undefined, busy: false, error: e instanceof Error ? e.message : 'Could not read this file.' } : x))); }
  };
  const add = (files: FileList | File[]) => {
    const list = [...files].filter(f => /\.(xlsx|xls|csv)$/i.test(f.name));
    const rejected = [...files].length - list.length;
    if (rejected) toast(`${rejected} file${rejected > 1 ? 's were' : ' was'} skipped: only .xlsx, .xls and .csv are supported.`, 'error');
    const ok = list.filter(f => f.size <= MAX); if (ok.length < list.length) toast('Files over 50 MB were skipped.', 'error');
    const start = items.length;
    setItems(xs => [...xs, ...ok.map(file => ({ file, type: 'auto' as const, busy: true }))]);
    ok.forEach((f, k) => analyse(f, 'auto', start + k));
  };
  const ready = items.filter(x => x.parsed && !x.error && canUpload(user!.role, x.folderId!));
  const save = async () => {
    setSaving(true); let n = 0;
    for (const it of ready) {
      try { await addFromFile(it.file, { type: it.parsed!.type, folderId: it.folderId, includeInDashboard: dash, includeInAssistant: assist, parsed: it.parsed }); n++; }
      catch (e) { toast(`${it.file.name}: ${e instanceof Error ? e.message : 'upload failed'}`, 'error'); }
    }
    setSaving(false);
    if (n) { toast(`${n} file${n > 1 ? 's' : ''} added. Dashboards and the assistant are updated.`); onClose(); }
  };
  const template = (t: DocumentType) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([TEMPLATES[t]], { type: 'text/csv' })); a.download = `template-${t}.csv`; a.click(); };

  return <Modal title="Add data" onClose={onClose} width={640}>
    <div className="grid gap-4">
      <div onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && input.current?.click()}
        className={`rounded-xl border-2 border-dashed grid place-items-center gap-1.5 py-8 px-4 text-center cursor-pointer transition-colors ${drag ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent'}`}>
        <UploadCloud size={28} className="text-accent" />
        <p className="font-semibold">Drop spreadsheets here, or click to choose</p>
        <p className="text-[12.5px] text-muted">Excel or CSV, up to 50 MB each. The type is detected from the column headers.</p>
        <input ref={input} id="file-input" type="file" multiple accept=".xlsx,.xls,.csv" className="hidden" onChange={e => { if (e.target.files) add(e.target.files); e.target.value = ''; }} />
      </div>

      {items.map((it, i) => <div key={i} className="rounded-xl border border-line p-3.5 grid gap-2.5">
        <div className="flex items-center gap-3">
          <FileSpreadsheet size={20} className="text-accent shrink-0" />
          <div className="flex-1 min-w-0"><p className="font-medium truncate">{it.file.name}</p><p className="text-[12px] text-muted">{(it.file.size / 1024).toFixed(0)} KB{it.parsed ? ` · ${it.parsed.rows.length.toLocaleString()} rows${it.parsed.meta.dateRange ? ` · ${it.parsed.meta.dateRange.start} to ${it.parsed.meta.dateRange.end}` : ''}` : ''}</p></div>
          {it.busy ? <span className="text-[12px] text-muted">Reading…</span> : it.error ? <AlertTriangle size={18} className="text-bad" /> : <CheckCircle2 size={18} className="text-good" />}
          <button className="text-faint hover:text-ink" onClick={() => setItems(xs => xs.filter((_, k) => k !== i))} aria-label={`Remove ${it.file.name}`}><X size={16} /></button>
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          <label className="grid gap-1 text-[12px] text-muted">Data type
            <select className="input" value={it.parsed?.type ?? it.type} onChange={e => { const t = e.target.value as DocumentType; setItems(xs => xs.map((x, k) => (k === i ? { ...x, type: t } : x))); analyse(it.file, t, i); }}>
              {DOC_TYPES.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select></label>
          <label className="grid gap-1 text-[12px] text-muted">Folder
            <select className="input" value={it.folderId ?? ''} onChange={e => setItems(xs => xs.map((x, k) => (k === i ? { ...x, folderId: e.target.value } : x)))}>
              {FOLDERS.filter(f => f.parentId || !FOLDERS.some(c => c.parentId === f.id)).map(f => <option key={f.id} value={f.id} disabled={!canUpload(user!.role, f.id)}>{f.name}{canUpload(user!.role, f.id) ? '' : ' (no access)'}</option>)}
            </select></label>
        </div>
        {it.error && <p className="text-[12.5px] text-bad">{it.error}</p>}
        {it.parsed && <div className="text-[12px] text-muted grid gap-1">
          <p>Using columns: {it.parsed.meta.mapped.map(m => <span key={m} className="chip chip-accent mr-1 mb-1">{m}</span>)}</p>
          {it.parsed.warnings.map(w => <p key={w} className="text-warn">{w}</p>)}
        </div>}
      </div>)}

      {items.length > 0 && <div className="grid gap-2.5 rounded-xl bg-sunken p-3.5">
        <label className="flex items-center justify-between gap-4 text-[13px]"><span><b className="font-medium">Use in dashboards</b><br /><span className="text-muted text-[12px]">Charts, KPIs and insights include these rows.</span></span><Toggle id="t-dash" label="Use in dashboards" checked={dash} onChange={setDash} /></label>
        <label className="flex items-center justify-between gap-4 text-[13px]"><span><b className="font-medium">Let the assistant answer from it</b><br /><span className="text-muted text-[12px]">A summary of the data, not the raw file, is used for answers.</span></span><Toggle id="t-assist" label="Assistant" checked={assist} onChange={setAssist} /></label>
      </div>}

      {items.length === 0 && <div className="grid gap-2">
        <p className="eyebrow">Expected columns</p>
        {DOC_TYPES.map(d => <div key={d.id} className="flex items-center gap-3 text-[12.5px]"><span className="w-36 shrink-0 font-medium">{d.label}</span><span className="flex-1 text-muted truncate">{d.hint}</span><button className="btn btn-ghost !h-7 !px-2 text-[12px]" onClick={() => template(d.id)}><Download size={13} /> Template</button></div>)}
      </div>}

      <div className="flex justify-end gap-2 pt-1">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!ready.length || saving || items.some(x => x.busy)} onClick={save}>{saving ? 'Saving…' : `Add ${ready.length || ''} file${ready.length === 1 ? '' : 's'}`}</button>
      </div>
    </div>
  </Modal>;
}

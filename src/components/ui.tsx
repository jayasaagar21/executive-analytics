import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, X } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import { useData } from '../state/data';
import { money } from '../lib/assistant';

/* ── formatting bound to the user's currency ── */
export function useFmt() {
  const { settings } = useData();
  const cur = settings.currency;
  const compact = (n: number) => { const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M' : a >= 1e4 ? (n / 1e3).toFixed(0) + 'K' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : Math.round(n).toLocaleString('en-US'); };
  const sym = { USD: '$', INR: '₹', EUR: '€', GBP: '£' }[cur];
  return {
    money: (n: number) => money(n, cur),
    moneyC: (n: number) => (n < 0 ? '-' : '') + sym + compact(Math.abs(n)),
    n: (n: number) => Math.round(n).toLocaleString('en-US'),
    nC: compact,
    pct: (n: number, d = 0) => `${n.toFixed(d)}%`,
    date: (iso: string) => (iso ? new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: iso.length === 10 ? 'UTC' : undefined }) : '–'),
    sym,
  };
}

export function Delta({ v, invert = false, suffix }: { v: number | null; invert?: boolean; suffix?: string }) {
  if (v === null || !isFinite(v)) return <span className="text-faint text-[12px]">no prior period</span>;
  if (Math.abs(v) < 0.005) return <span className="text-faint text-[12px]">flat{suffix ? ' ' + suffix : ''}</span>;
  const good = invert ? v < 0 : v > 0;
  const I = v > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center gap-0.5 text-[12px] font-semibold ${good ? 'text-good' : 'text-bad'}`}><I size={13} strokeWidth={2.5} />{Math.abs(v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0)}%{suffix && <span className="font-normal text-faint ml-1">{suffix}</span>}</span>;
}

export function Panel({ title, sub, right, children, className = '', id }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return <section className={`card grid gap-4 content-start ${className}`} id={id}>
    <header className="flex items-start justify-between gap-3 flex-wrap">
      <div className="grid gap-0.5 min-w-0"><h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>{sub && <p className="text-[12.5px] text-muted">{sub}</p>}</div>
      {right}
    </header>
    {children}
  </section>;
}

export function Spark({ data, color = 'var(--accent)', h = 32, w = 96 }: { data: number[]; color?: string; h?: number; w?: number }) {
  if (data.length < 2) return null;
  return <div style={{ width: w, height: h }}><ResponsiveContainer><LineChart data={data.map((v, i) => ({ v, i }))} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}><Line type="monotone" dataKey="v" stroke={color} strokeWidth={1.6} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>;
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body: string; action?: ReactNode }) {
  return <div className="grid place-items-center text-center gap-2 py-10 px-4">
    {icon && <div className="w-11 h-11 rounded-xl bg-sunken grid place-items-center text-muted">{icon}</div>}
    <p className="font-semibold">{title}</p><p className="text-muted text-[13px] max-w-[46ch]">{body}</p>{action && <div className="mt-2">{action}</div>}
  </div>;
}

export function Modal({ title, onClose, children, width = 560 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); ref.current?.focus(); return () => removeEventListener('keydown', k); }, [onClose]);
  return <div className="fixed inset-0 z-50 grid place-items-center p-4 bg-black/40 backdrop-blur-[2px]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="card rise !p-0 w-full max-h-[calc(100vh-32px)] overflow-hidden flex flex-col outline-none" style={{ maxWidth: width }}>
      <header className="flex items-center justify-between px-5 py-4 border-b border-line"><h2 className="font-semibold text-[15px]">{title}</h2><button className="btn btn-ghost !h-8 !px-2" onClick={onClose} aria-label="Close"><X size={16} /></button></header>
      <div className="overflow-y-auto p-5">{children}</div>
    </div>
  </div>;
}

/** Two-step button so destructive actions never need a browser confirm(). */
export function ConfirmButton({ children, confirmLabel = 'Confirm', onConfirm, className = 'btn btn-ghost btn-danger', disabled }: { children: ReactNode; confirmLabel?: string; onConfirm: () => void; className?: string; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(t); }, [armed]);
  return <button className={className + (armed ? ' !bg-bad !text-white !border-bad' : '')} disabled={disabled} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>{armed ? confirmLabel : children}</button>;
}

export function Toggle({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id: string }) {
  return <button id={id} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
    className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${checked ? 'bg-accent' : 'bg-line-strong'}`}>
    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
  </button>;
}

export const tip = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, fontSize: 12, boxShadow: 'var(--shadow)', padding: '8px 10px' },
  labelStyle: { color: 'var(--ink)', fontWeight: 600, marginBottom: 2 }, itemStyle: { color: 'var(--ink)', padding: 0 }, cursor: { fill: 'var(--sunken)', opacity: 0.6 },
};
export const ax = { tick: { fill: 'var(--faint)', fontSize: 11 }, axisLine: false as const, tickLine: false as const };
export const CAT = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c7)'];

export function PageHead({ eyebrow, title, sub, right }: { eyebrow: string; title: string; sub?: ReactNode; right?: ReactNode }) {
  return <div className="flex items-end justify-between gap-4 flex-wrap">
    <div className="grid gap-1 min-w-0"><span className="eyebrow">{eyebrow}</span><h1 className="display text-[34px] leading-[1.05]">{title}</h1>{sub && <p className="text-muted max-w-[72ch]">{sub}</p>}</div>
    {right}
  </div>;
}

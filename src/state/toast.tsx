import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

type Kind = 'success' | 'error' | 'info';
interface T { id: number; kind: Kind; text: string }
const Ctx = createContext<(text: string, kind?: Kind) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<T[]>([]);
  const push = useCallback((text: string, kind: Kind = 'success') => {
    const id = Date.now() + Math.random();
    setList(l => [...l.slice(-3), { id, kind, text }]);
    setTimeout(() => setList(l => l.filter(t => t.id !== id)), kind === 'error' ? 7000 : 4000);
  }, []);
  const Icon = { success: CheckCircle2, error: AlertTriangle, info: Info };
  const tone = { success: 'text-good', error: 'text-bad', info: 'text-info' };
  return <Ctx.Provider value={push}>
    {children}
    <div className="fixed z-[70] grid gap-2 w-[min(380px,calc(100vw-32px))]" style={{ right: 'max(16px, env(safe-area-inset-right, 0px))', bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }} role="status" aria-live="polite">
      {list.map(t => { const I = Icon[t.kind]; return <div key={t.id} className="card rise flex items-start gap-3 !py-3 !px-4">
        <I size={18} className={`mt-0.5 shrink-0 ${tone[t.kind]}`} />
        <p className="flex-1 text-[13px]">{t.text}</p>
        <button className="text-faint hover:text-ink" onClick={() => setList(l => l.filter(x => x.id !== t.id))} aria-label="Dismiss"><X size={15} /></button>
      </div>; })}
    </div>
  </Ctx.Provider>;
}

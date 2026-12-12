import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';

type Kind = 'success' | 'error';
interface ToastAction { label: string; onClick: () => void }
type Show = (message: string, kind?: Kind, action?: ToastAction) => void;
const ToastCtx = createContext<Show>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: Kind; n: number; action?: ToastAction } | null>(null);
  const show = useCallback<Show>((message, kind = 'success', action) => {
    const n = Date.now();
    setToast({ message, kind, n, action });
    setTimeout(() => setToast((t) => (t?.n === n ? null : t)), action ? 5000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div
          role="status"
          className={`fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-lg items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-sm text-white shadow-xl backdrop-blur-md [animation:toast-in_.25s_ease-out] ${toast.kind === 'error' ? 'border-white/20 bg-danger/95' : 'border-white/20 bg-success/95'}`}
        >
          {toast.kind === 'error' ? <CircleAlert size={18} className="shrink-0" aria-hidden /> : <CircleCheck size={18} className="shrink-0" aria-hidden />}
          <span className="min-w-0 flex-1">{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="shrink-0 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold hover:bg-white/30"
              onClick={() => { toast.action?.onClick(); setToast(null); }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
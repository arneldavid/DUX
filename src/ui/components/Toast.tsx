import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Kind = 'success' | 'error';
const ToastCtx = createContext<(message: string, kind?: Kind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: Kind; n: number } | null>(null);
  const show = useCallback((message: string, kind: Kind = 'success') => {
    const n = Date.now();
    setToast({ message, kind, n });
    setTimeout(() => setToast((t) => (t?.n === n ? null : t)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div
          role="status"
          className={`fixed inset-x-4 bottom-20 z-50 rounded-xl px-4 py-3 text-sm text-white shadow-lg [animation:toast-in_.25s_ease-out] ${toast.kind === 'error' ? 'bg-danger' : 'bg-success'}`}
        >
          {toast.message}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

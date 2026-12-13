import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface ToastContextValue {
  pushToast: (kind: ToastKind, title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (kind: ToastKind, title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-4), { id, kind, title, message }]);
      setTimeout(() => removeToast(id), 4500);
    },
    [removeToast],
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]"
        role="region"
        aria-label="Notifications"
      >
        {toasts.map((t) => {
          const Icon =
            t.kind === 'success'
              ? CheckCircle2
              : t.kind === 'warning'
                ? AlertTriangle
                : t.kind === 'error'
                  ? XCircle
                  : Info;
          const borderColor =
            t.kind === 'success'
              ? 'border-[#22A06B]/60'
              : t.kind === 'warning'
                ? 'border-[#D99A28]/60'
                : t.kind === 'error'
                  ? 'border-[#D64545]/70'
                  : 'border-[#2B2B2B]';
          const iconColor =
            t.kind === 'success'
              ? 'text-[#22A06B]'
              : t.kind === 'warning'
                ? 'text-[#D99A28]'
                : t.kind === 'error'
                  ? 'text-[#D64545]'
                  : 'text-[#A1A1AA]';

          return (
            <div
              key={t.id}
              className={`bg-[#181818] border ${borderColor} rounded-lg px-3.5 py-3 shadow-xl flex items-start gap-2.5 text-sm`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
              <div className="flex-1 min-w-0">
                <div className="font-medium text-[#F5F5F5]">{t.title}</div>
                {t.message && <div className="text-xs text-[#A1A1AA] mt-0.5 break-words">{t.message}</div>}
              </div>
              <button
                type="button"
                onClick={() => removeToast(t.id)}
                className="text-[#71717A] hover:text-[#F5F5F5] p-0.5"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';

const ToastContext = createContext(null);

const variantMeta = {
  success: {
    icon: CheckCircle2,
    classes: 'border-emerald-200 bg-white text-slate-900',
    iconClasses: 'text-emerald-700',
  },
  error: {
    icon: AlertCircle,
    classes: 'border-red-200 bg-white text-slate-900',
    iconClasses: 'text-red-700',
  },
  warning: {
    icon: AlertCircle,
    classes: 'border-amber-200 bg-white text-slate-900',
    iconClasses: 'text-amber-600',
  },
  info: {
    icon: Info,
    classes: 'border-slate-200 bg-white text-slate-900',
    iconClasses: 'text-slate-600',
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, variant = 'info', duration = 4500 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev, { id, title, description, variant }]);
      if (duration > 0) {
        window.setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss]
  );

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((item) => {
          const meta = variantMeta[item.variant] || variantMeta.info;
          const Icon = meta.icon;
          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                'pointer-events-auto flex items-start gap-2.5 rounded-md border px-3.5 py-3 shadow-sm',
                meta.classes
              )}
            >
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', meta.iconClasses)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                {item.title && <p className="text-xs font-semibold text-slate-900">{item.title}</p>}
                {item.description && <p className="mt-0.5 text-xs text-slate-600">{item.description}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

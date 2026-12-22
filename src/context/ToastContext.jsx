import React, { createContext, useContext, useState, useCallback, useRef, useMemo } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const TOAST_STYLES = {
  success: {
    container: 'bg-emerald-50 border-emerald-300 text-emerald-950',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600'
  },
  error: {
    container: 'bg-rose-50 border-rose-300 text-rose-950',
    icon: AlertCircle,
    iconColor: 'text-rose-600'
  },
  warning: {
    container: 'bg-amber-50 border-amber-300 text-amber-950',
    icon: AlertTriangle,
    iconColor: 'text-amber-600'
  },
  info: {
    container: 'bg-sky-50 border-sky-300 text-sky-950',
    icon: Info,
    iconColor: 'text-sky-600'
  }
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const pushToast = useCallback((type, message, durationMs = 4200) => {
    if (!message) return null;
    const id = `toast-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const nextItem = { id, type, message: String(message) };

    setToasts(prev => {
      const updated = [...prev, nextItem];
      if (updated.length > 4) {
        const dropped = updated.slice(0, updated.length - 4);
        dropped.forEach(d => {
          const oldTimer = timersRef.current.get(d.id);
          if (oldTimer) {
            clearTimeout(oldTimer);
            timersRef.current.delete(d.id);
          }
        });
        return updated.slice(-4);
      }
      return updated;
    });

    if (durationMs > 0) {
      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    }

    return id;
  }, [dismissToast]);

  const toast = useMemo(() => ({
    success: (msg, duration) => pushToast('success', msg, duration),
    error: (msg, duration = 5500) => pushToast('error', msg, duration),
    warning: (msg, duration = 5200) => pushToast('warning', msg, duration),
    info: (msg, duration) => pushToast('info', msg, duration)
  }), [pushToast]);

  const value = useMemo(() => ({ toast, dismissToast }), [toast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Pila de notificaciones no bloqueantes */}
      <div
        className="fixed top-4 right-4 z-[90] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
        aria-live="polite"
      >
        {toasts.map(item => {
          const style = TOAST_STYLES[item.type] || TOAST_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              role="status"
              className={`pointer-events-auto border rounded-2xl px-3.5 py-2.5 shadow-lg flex items-start gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-top-2 duration-200 ${style.container}`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconColor}`} />
              <span className="flex-1 leading-snug whitespace-pre-line">{item.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                className="p-0.5 rounded-lg opacity-60 hover:opacity-100 hover:bg-black/5 transition-all shrink-0"
                aria-label="Cerrar notificación"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

const FALLBACK_TOAST = {
  success: (msg) => console.info('[OK]', msg),
  error: (msg) => console.error('[ERROR]', msg),
  warning: (msg) => console.warn('[WARN]', msg),
  info: (msg) => console.info('[INFO]', msg)
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { toast: FALLBACK_TOAST, dismissToast: () => {} };
  }
  return ctx;
}

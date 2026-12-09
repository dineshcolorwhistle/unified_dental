import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { AppIcon } from '../../components/ui/AppIcon';
import { STAGE_STYLES, type StageVariant } from '../../components/ui/StageBadge';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
}

interface ToastContextType {
  toast: {
    success: (message: string, title?: string) => void;
    error: (message: string, title?: string) => void;
    warning: (message: string, title?: string) => void;
    info: (message: string, title?: string) => void;
  };
  showToast: (item: Omit<ToastItem, 'id'>) => void;
  removeToast: (id: string) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

const TOAST_STYLE_MAP: Record<ToastType, { variant: StageVariant; icon: string; accentBorder: string }> = {
  success: { variant: 'emerald', icon: 'check_circle', accentBorder: 'border-l-success' },
  error: { variant: 'rose', icon: 'error', accentBorder: 'border-l-light-error' },
  warning: { variant: 'amber', icon: 'warning', accentBorder: 'border-l-warning' },
  info: { variant: 'blue', icon: 'info', accentBorder: 'border-l-light-primary' },
};

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const showToast = useCallback((item: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    const newToast: ToastItem = { ...item, id };

    setToasts((prev) => [...prev, newToast]);

    const duration = item.duration || (item.type === 'error' ? 6000 : 4000);
    const timer = setTimeout(() => {
      timersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
    timersRef.current.set(id, timer);
  }, []);

  const toast = useMemo(
    () => ({
      success: (message: string, title?: string) => showToast({ type: 'success', message, title }),
      error: (message: string, title?: string) => showToast({ type: 'error', message, title }),
      warning: (message: string, title?: string) => showToast({ type: 'warning', message, title }),
      info: (message: string, title?: string) => showToast({ type: 'info', message, title }),
    }),
    [showToast],
  );

  const contextValue = useMemo<ToastContextType>(
    () => ({
      toast,
      showToast,
      removeToast,
      ...toast,
    }),
    [toast, showToast, removeToast],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}

      {/* Toast Notification Stack */}
      <div
        aria-live="polite"
        className="fixed top-4 right-4 sm:top-6 sm:right-6 z-[9999] flex flex-col gap-3 max-w-[420px] w-[calc(100vw-32px)] sm:w-[calc(100vw-48px)] pointer-events-none"
      >
        {toasts.map((t) => {
          const config = TOAST_STYLE_MAP[t.type];
          const tokens = STAGE_STYLES[config.variant];

          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto bg-light-surface text-light-on-surface rounded-lg p-3.5 sm:p-4 shadow-bento-lg border border-hairline-border border-l-4 ${config.accentBorder} flex items-start gap-3 transition-all duration-surface-enter ease-surface-enter`}
            >
              <span
                className={`w-8 h-8 rounded-md ${tokens.bg} ${tokens.text} inline-flex items-center justify-center shrink-0 mt-0.5`}
              >
                <AppIcon name={config.icon} size="lg" />
              </span>

              <div className="flex-1 min-w-0">
                {t.title && (
                  <div className="font-headline text-body-md font-semibold text-light-on-surface mb-0.5">
                    {t.title}
                  </div>
                )}
                <div className="font-body text-body-sm text-light-on-surface-variant leading-snug break-words">
                  {t.message}
                </div>
              </div>

              <button
                type="button"
                onClick={() => removeToast(t.id)}
                aria-label="Close notification"
                className="w-8 h-8 rounded-md text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface flex items-center justify-center shrink-0 transition-colors"
              >
                <AppIcon name="close" size="md" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

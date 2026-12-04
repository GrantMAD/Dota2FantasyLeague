'use client';

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

export type ToastType = 'success' | 'error' | 'info' | 'loading';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  action?: ToastAction;
  secondaryAction?: ToastAction;
  onDismiss?: () => void;
  stackPosition?: 'top' | 'bottom';
  notificationType?: string;
  badge?: string;
  timestamp?: string;
}

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number; // 0 means persistent (e.g. for loading toasts)
  action?: ToastAction;
  secondaryAction?: ToastAction;
  stackPosition?: 'top' | 'bottom';
  notificationType?: string;
  badge?: string;
  timestamp?: string;
}

interface TimerMeta {
  timeoutId: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  remainingMs: number;
}

interface ToastContextValue {
  toasts: Toast[];
  exitingToastIds: ReadonlySet<string>;
  pausedToastIds: ReadonlySet<string>;
  toast: {
    success: (title: string, message?: string, duration?: number) => string;
    error: (title: string, message?: string, duration?: number) => string;
    info: (title: string, message?: string, duration?: number, options?: ToastOptions) => string;
    loading: (title: string, message?: string) => string;
    dismiss: (id: string) => void;
    dismissAll: () => void;
    pause: (id: string) => void;
    resume: (id: string) => void;
  };
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const DEFAULT_DURATION = 4000;
const RESUME_MIN_MS = 400;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [exitingToastIds, setExitingToastIds] = useState<Set<string>>(new Set());
  const [pausedToastIds, setPausedToastIds] = useState<Set<string>>(new Set());
  const exitingToastIdsRef = useRef(new Set<string>());
  const timerMetaRef = useRef<Map<string, TimerMeta>>(new Map());
  const exitTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const onDismissRef = useRef<Map<string, () => void>>(new Map());

  const clearScheduledTimer = useCallback((id: string) => {
    const meta = timerMetaRef.current.get(id);
    if (meta?.timeoutId) {
      clearTimeout(meta.timeoutId);
      meta.timeoutId = null;
    }
  }, []);

  const dismiss = useCallback((id: string) => {
    clearScheduledTimer(id);
    timerMetaRef.current.delete(id);
    setPausedToastIds((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });

    if (exitingToastIdsRef.current.has(id)) return;
    exitingToastIdsRef.current.add(id);
    setExitingToastIds((current) => new Set(current).add(id));

    const exitTimer = setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      setExitingToastIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      exitingToastIdsRef.current.delete(id);
      exitTimeoutsRef.current.delete(id);
      const onDismiss = onDismissRef.current.get(id);
      onDismissRef.current.delete(id);
      onDismiss?.();
    }, 180);
    exitTimeoutsRef.current.set(id, exitTimer);
  }, [clearScheduledTimer]);

  const dismissAll = useCallback(() => {
    setToasts((current) => {
      current.forEach((item) => dismiss(item.id));
      return current;
    });
  }, [dismiss]);

  const scheduleDismiss = useCallback((id: string, durationMs: number) => {
    clearScheduledTimer(id);
    const timeoutId = setTimeout(() => {
      timerMetaRef.current.delete(id);
      dismiss(id);
    }, durationMs);
    timerMetaRef.current.set(id, {
      timeoutId,
      startedAt: Date.now(),
      remainingMs: durationMs,
    });
  }, [clearScheduledTimer, dismiss]);

  const pause = useCallback((id: string) => {
    if (exitingToastIdsRef.current.has(id)) return;
    const meta = timerMetaRef.current.get(id);
    if (!meta || meta.timeoutId === null) return;
    clearTimeout(meta.timeoutId);
    meta.timeoutId = null;
    meta.remainingMs = Math.max(0, meta.remainingMs - (Date.now() - meta.startedAt));
    setPausedToastIds((current) => {
      if (current.has(id)) return current;
      return new Set(current).add(id);
    });
  }, []);

  const resume = useCallback((id: string) => {
    if (exitingToastIdsRef.current.has(id)) return;
    setPausedToastIds((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    const meta = timerMetaRef.current.get(id);
    if (!meta || meta.timeoutId !== null) return;
    scheduleDismiss(id, Math.max(RESUME_MIN_MS, meta.remainingMs));
  }, [scheduleDismiss]);

  useEffect(() => {
    const timers = timerMetaRef.current;
    const exitTimers = exitTimeoutsRef.current;
    const dismissHandlers = onDismissRef.current;
    return () => {
      timers.forEach((meta) => {
        if (meta.timeoutId) clearTimeout(meta.timeoutId);
      });
      exitTimers.forEach(clearTimeout);
      timers.clear();
      exitTimers.clear();
      dismissHandlers.clear();
    };
  }, []);

  const addToast = useCallback(
    (type: ToastType, title: string, message?: string, duration?: number, options?: ToastOptions): string => {
      const id = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).substring(2, 9);

      const toastDuration = duration !== undefined ? duration : (type === 'loading' ? 0 : DEFAULT_DURATION);
      const newToast: Toast = {
        id,
        type,
        title,
        message,
        duration: toastDuration,
        action: options?.action,
        secondaryAction: options?.secondaryAction,
        stackPosition: options?.stackPosition,
        notificationType: options?.notificationType,
        badge: options?.badge,
        timestamp: options?.timestamp,
      };
      if (options?.onDismiss) onDismissRef.current.set(id, options.onDismiss);

      setToasts((current) => {
        const next = newToast.stackPosition === 'bottom'
          ? [...current, newToast]
          : [newToast, ...current];
        const protectedCount = next.filter((toast) => toast.action || onDismissRef.current.has(toast.id)).length;
        const regularLimit = Math.max(0, 3 - protectedCount);
        let regularCount = 0;
        return next.filter((toast) => {
          if (toast.action || onDismissRef.current.has(toast.id)) return true;
          if (regularCount >= regularLimit) return false;
          regularCount += 1;
          return true;
        });
      });

      if (toastDuration > 0) {
        scheduleDismiss(id, toastDuration);
      }

      return id;
    },
    [scheduleDismiss]
  );

  const success = useCallback((title: string, message?: string, duration?: number) => {
    return addToast('success', title, message, duration);
  }, [addToast]);

  const error = useCallback((title: string, message?: string, duration?: number) => {
    return addToast('error', title, message, duration);
  }, [addToast]);

  const info = useCallback((title: string, message?: string, duration?: number, options?: ToastOptions) => {
    return addToast('info', title, message, duration, options);
  }, [addToast]);

  const loading = useCallback((title: string, message?: string) => {
    return addToast('loading', title, message, 0);
  }, [addToast]);

  const value: ToastContextValue = {
    toasts,
    exitingToastIds,
    pausedToastIds,
    toast: {
      success,
      error,
      info,
      loading,
      dismiss,
      dismissAll,
      pause,
      resume,
    },
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context.toast;
}

export function useToastState() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToastState must be used within a ToastProvider');
  }
  return context;
}

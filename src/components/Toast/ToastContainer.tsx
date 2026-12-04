'use client';

import React from 'react';
import { X } from 'lucide-react';
import { useToast, useToastState } from './ToastContext';
import { ToastItem } from './ToastItem';

export function ToastContainer() {
  const { toasts, exitingToastIds, pausedToastIds } = useToastState();
  const { dismissAll } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-3 top-3 z-[9999] flex flex-col gap-2.5 sm:inset-x-auto sm:top-auto sm:bottom-5 sm:right-5 sm:w-[24rem]"
    >
      {toasts.length >= 2 ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={dismissAll}
            className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-raised)]/95 px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] shadow-md shadow-slate-900/10 backdrop-blur-md transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] dark:shadow-black/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            <span>Clear all ({toasts.length})</span>
          </button>
        </div>
      ) : null}

      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast-stack-item pointer-events-auto ${exitingToastIds.has(toast.id) ? 'is-exiting' : 'animate-toast-in'}`}
        >
          <div className="toast-stack-item-inner">
            <ToastItem
              toast={toast}
              isExiting={exitingToastIds.has(toast.id)}
              isPaused={pausedToastIds.has(toast.id)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

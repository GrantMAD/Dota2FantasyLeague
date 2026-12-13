'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useToast, useToastState } from './ToastContext';
import { ToastItem } from './ToastItem';
import { TOAST_MOBILE_MEDIA_QUERY } from './toast-theme';

export function ToastContainer() {
  const { toasts, exitingToastIds, pausedToastIds } = useToastState();
  const { dismissAll, pause, resume } = useToast();
  const [isMobile, setIsMobile] = useState(false);
  const [mobileTop, setMobileTop] = useState(112);
  const mobileHiddenToastIds = useRef(new Set<string>());

  useEffect(() => {
    const mediaQuery = window.matchMedia(TOAST_MOBILE_MEDIA_QUERY);
    const updateViewport = () => setIsMobile(mediaQuery.matches);
    updateViewport();
    mediaQuery.addEventListener('change', updateViewport);
    return () => mediaQuery.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    let frame = 0;
    let observedHeader: HTMLElement | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const updatePosition = () => {
      const header = document.querySelector<HTMLElement>(
        '.dashboard-header, .admin-console main > div > div:first-child',
      );
      if (!header) return;
      if (header !== observedHeader) {
        resizeObserver?.disconnect();
        observedHeader = header;
        resizeObserver?.observe(header);
      }

      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        setMobileTop(Math.ceil(header.getBoundingClientRect().bottom + 12));
      });
    };

    resizeObserver = new ResizeObserver(updatePosition);
    const mutationObserver = new MutationObserver(updatePosition);
    mutationObserver.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, { passive: true });
    updatePosition();

    return () => {
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!isMobile) {
      mobileHiddenToastIds.current.forEach(resume);
      mobileHiddenToastIds.current.clear();
      return;
    }

    const visibleToastId = toasts[0]?.id;
    const activeToastIds = new Set(toasts.map((toast) => toast.id));
    mobileHiddenToastIds.current.forEach((id) => {
      if (!activeToastIds.has(id)) mobileHiddenToastIds.current.delete(id);
    });

    toasts.forEach((toast) => {
      if (toast.id === visibleToastId) {
        if (mobileHiddenToastIds.current.delete(toast.id)) resume(toast.id);
      } else {
        mobileHiddenToastIds.current.add(toast.id);
        pause(toast.id);
      }
    });
  }, [isMobile, pause, resume, toasts]);

  if (toasts.length === 0) return null;
  const visibleToasts = isMobile ? toasts.slice(0, 1) : toasts;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      style={isMobile ? { top: `${mobileTop}px` } : undefined}
      className="pointer-events-none fixed inset-x-3 top-3 z-[9999] mx-auto flex w-auto max-w-[24rem] flex-col gap-2 sm:inset-x-auto sm:top-auto sm:bottom-5 sm:right-24 sm:mx-0 sm:w-[24rem] sm:gap-2.5"
    >
      {toasts.length >= 2 && !isMobile ? (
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

      {visibleToasts.map((toast) => (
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

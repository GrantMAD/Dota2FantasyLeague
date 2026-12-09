'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Bug,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  Info,
  Loader2,
  Radio,
  Shield,
  Swords,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react';
import { Toast, useToast } from './ToastContext';
import {
  formatToastRelativeTime,
  getToastAriaRole,
  getToastVisualConfig,
  type ToastCategoryKey,
} from './toast-theme';

interface ToastItemProps {
  toast: Toast;
  isExiting: boolean;
  isPaused: boolean;
}

function renderCategoryIcon(categoryKey: ToastCategoryKey, className: string) {
  switch (categoryKey) {
    case 'live':
      return <Radio className={className} aria-hidden="true" />;
    case 'deadline':
      return <Clock className={className} aria-hidden="true" />;
    case 'scoring':
      return <TrendingUp className={className} aria-hidden="true" />;
    case 'match':
      return <Swords className={className} aria-hidden="true" />;
    case 'market':
      return <CircleDollarSign className={className} aria-hidden="true" />;
    case 'squad':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'league':
      return <Shield className={className} aria-hidden="true" />;
    case 'support':
      return <Bug className={className} aria-hidden="true" />;
    case 'digest':
      return <BellRing className={className} aria-hidden="true" />;
    case 'success':
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case 'error':
      return <XCircle className={className} aria-hidden="true" />;
    case 'loading':
      return <Loader2 className={`${className} animate-spin`} aria-hidden="true" />;
    case 'info':
    default:
      return <Info className={className} aria-hidden="true" />;
  }
}

export function ToastItem({ toast, isExiting, isPaused }: ToastItemProps) {
  const { dismiss, pause, resume } = useToast();
  const duration = toast.duration ?? 4000;
  const config = getToastVisualConfig(toast.type, toast.notificationType, toast.badge);
  const ariaRole = getToastAriaRole(toast.type, config.categoryKey);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!toast.timestamp) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, [toast.timestamp]);

  const relativeTime = formatToastRelativeTime(toast.timestamp, nowMs);

  const handleDismiss = () => {
    dismiss(toast.id);
  };

  return (
    <div
      role={ariaRole}
      onMouseEnter={() => pause(toast.id)}
      onMouseLeave={() => resume(toast.id)}
      onFocus={() => pause(toast.id)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          resume(toast.id);
        }
      }}
      className={`relative flex w-full flex-col overflow-hidden rounded-xl border bg-[var(--surface-raised)]/95 backdrop-blur-md shadow-xl shadow-slate-900/12 dark:shadow-black/45 transition-all duration-200 ease-out transform sm:rounded-2xl ${config.cardTintClass} ${
        isExiting ? 'opacity-0 translate-x-4' : 'opacity-100 translate-x-0'
      }`}
    >
      {/* Slim top category accent bar */}
      <div className={`h-0.5 w-full ${config.accentBarClass}`} />

      <div className="flex items-start gap-2 p-2.5 sm:gap-3 sm:p-3.5">
        {/* Category / Status Icon Tile */}
        <div className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border sm:h-9 sm:w-9 sm:rounded-xl ${config.iconTileClass}`}>
          {renderCategoryIcon(config.categoryKey, `h-3.5 w-3.5 sm:h-4 sm:w-4 ${config.iconClass}`)}
          {config.livePulse ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5"
            >
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[var(--surface-raised)]" />
            </span>
          ) : null}
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1">
          {config.badgeLabel || relativeTime ? (
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              {config.badgeLabel ? (
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${config.badgeClass}`}
                >
                  {config.badgeLabel}
                </span>
              ) : null}
              {relativeTime ? (
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  {relativeTime}
                </span>
              ) : null}
            </div>
          ) : null}

          <h4 className="line-clamp-1 text-[13px] font-semibold leading-snug text-[var(--text-primary)] sm:line-clamp-2 sm:text-sm">
            {toast.title}
          </h4>

          {toast.message ? (
            <p className="mt-0.5 line-clamp-2 break-words text-[11px] leading-snug text-[var(--text-secondary)] sm:mt-1 sm:line-clamp-3 sm:text-xs sm:leading-relaxed">
              {toast.message}
            </p>
          ) : null}

          {toast.action || toast.secondaryAction ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:mt-2.5">
              {toast.action ? (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      toast.action?.onClick();
                    } finally {
                      handleDismiss();
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 ${config.primaryButtonClass}`}
                >
                  <span>{toast.action.label}</span>
                  <span aria-hidden="true">→</span>
                </button>
              ) : null}
              {toast.secondaryAction ? (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      toast.secondaryAction?.onClick();
                    } finally {
                      handleDismiss();
                    }
                  }}
                  className="hidden items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)]/70 px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 sm:inline-flex"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>{toast.secondaryAction.label}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Dismiss Button */}
        <button
          onClick={handleDismiss}
          type="button"
          aria-label="Dismiss notification"
          className="shrink-0 rounded-lg p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 sm:p-1"
        >
          <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Countdown Progress Bar (pauses on hover/focus) */}
      {duration > 0 ? (
        <div className="h-0.5 w-full overflow-hidden bg-[var(--surface-muted)]">
          <div
            className={`toast-progress-bar h-full ${config.progressBarClass}`}
            style={{
              animationDuration: `${duration}ms`,
              animationPlayState: isPaused ? 'paused' : 'running',
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

import type { ToastType } from './ToastContext';

export const TOAST_MOBILE_MEDIA_QUERY = '(max-width: 639px)';

export type ToastCategoryKey =
  | 'live'
  | 'deadline'
  | 'scoring'
  | 'match'
  | 'market'
  | 'squad'
  | 'league'
  | 'support'
  | 'digest'
  | 'success'
  | 'error'
  | 'loading'
  | 'info';

export interface ToastVisualConfig {
  categoryKey: ToastCategoryKey;
  badgeLabel: string | null;
  livePulse: boolean;
  /** Subtle top accent bar & timer progress bar classes (avoiding globals.css .amber overrides). */
  accentBarClass: string;
  progressBarClass: string;
  /** Theme-aware icon container & foreground styling across light and dark mode. */
  iconTileClass: string;
  iconClass: string;
  badgeClass: string;
  cardTintClass: string;
  primaryButtonClass: string;
}

const CATEGORY_MAP: Record<ToastCategoryKey, Omit<ToastVisualConfig, 'categoryKey'>> = {
  live: {
    badgeLabel: 'Live',
    livePulse: true,
    accentBarClass: 'bg-rose-500',
    progressBarClass: 'bg-rose-500',
    iconTileClass: 'bg-rose-100 border-rose-200 dark:bg-rose-500/15 dark:border-rose-500/30',
    iconClass: 'text-rose-600 dark:text-rose-400',
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    cardTintClass: 'border-rose-300/80 dark:border-rose-500/35',
    primaryButtonClass: 'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500/20 dark:text-rose-200 dark:hover:bg-rose-500/30',
  },
  deadline: {
    badgeLabel: 'Deadline',
    livePulse: false,
    accentBarClass: 'bg-orange-500',
    progressBarClass: 'bg-orange-500',
    iconTileClass: 'bg-orange-100 border-orange-200 dark:bg-orange-500/15 dark:border-orange-500/30',
    iconClass: 'text-orange-600 dark:text-orange-400',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
    cardTintClass: 'border-orange-300/80 dark:border-orange-500/35',
    primaryButtonClass: 'bg-orange-600 text-white hover:bg-orange-700 dark:bg-orange-500/20 dark:text-orange-200 dark:hover:bg-orange-500/30',
  },
  scoring: {
    badgeLabel: 'Scoring',
    livePulse: false,
    accentBarClass: 'bg-emerald-500',
    progressBarClass: 'bg-emerald-500',
    iconTileClass: 'bg-emerald-100 border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-500/30',
    iconClass: 'text-emerald-700 dark:text-emerald-400',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    cardTintClass: 'border-emerald-300/80 dark:border-emerald-500/35',
    primaryButtonClass: 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-500/30',
  },
  match: {
    badgeLabel: 'Match',
    livePulse: false,
    accentBarClass: 'bg-teal-500',
    progressBarClass: 'bg-teal-500',
    iconTileClass: 'bg-teal-100 border-teal-200 dark:bg-teal-500/15 dark:border-teal-500/30',
    iconClass: 'text-teal-700 dark:text-teal-300',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
    cardTintClass: 'border-teal-300/80 dark:border-teal-500/35',
    primaryButtonClass: 'bg-teal-600 text-white hover:bg-teal-700 dark:bg-teal-500/20 dark:text-teal-200 dark:hover:bg-teal-500/30',
  },
  market: {
    badgeLabel: 'Market',
    livePulse: false,
    accentBarClass: 'bg-cyan-500',
    progressBarClass: 'bg-cyan-500',
    iconTileClass: 'bg-cyan-100 border-cyan-200 dark:bg-cyan-500/15 dark:border-cyan-500/30',
    iconClass: 'text-cyan-700 dark:text-cyan-300',
    badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
    cardTintClass: 'border-cyan-300/80 dark:border-cyan-500/35',
    primaryButtonClass: 'bg-cyan-600 text-white hover:bg-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-200 dark:hover:bg-cyan-500/30',
  },
  squad: {
    badgeLabel: 'Squad',
    livePulse: false,
    accentBarClass: 'bg-orange-500',
    progressBarClass: 'bg-orange-500',
    iconTileClass: 'bg-orange-100 border-orange-200 dark:bg-orange-500/15 dark:border-orange-500/30',
    iconClass: 'text-orange-600 dark:text-orange-400',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
    cardTintClass: 'border-orange-300/80 dark:border-orange-500/35',
    primaryButtonClass: 'bg-orange-600 text-white hover:bg-orange-700 dark:bg-orange-500/20 dark:text-orange-200 dark:hover:bg-orange-500/30',
  },
  league: {
    badgeLabel: 'League',
    livePulse: false,
    accentBarClass: 'bg-violet-500',
    progressBarClass: 'bg-violet-500',
    iconTileClass: 'bg-violet-100 border-violet-200 dark:bg-violet-500/15 dark:border-violet-500/30',
    iconClass: 'text-violet-700 dark:text-violet-300',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
    cardTintClass: 'border-violet-300/80 dark:border-violet-500/35',
    primaryButtonClass: 'bg-violet-600 text-white hover:bg-violet-700 dark:bg-violet-500/20 dark:text-violet-200 dark:hover:bg-violet-500/30',
  },
  support: {
    badgeLabel: 'Support',
    livePulse: false,
    accentBarClass: 'bg-sky-500',
    progressBarClass: 'bg-sky-500',
    iconTileClass: 'bg-sky-100 border-sky-200 dark:bg-sky-500/15 dark:border-sky-500/30',
    iconClass: 'text-sky-700 dark:text-sky-300',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
    cardTintClass: 'border-sky-300/80 dark:border-sky-500/35',
    primaryButtonClass: 'bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500/20 dark:text-sky-200 dark:hover:bg-sky-500/30',
  },
  digest: {
    badgeLabel: 'Unread',
    livePulse: false,
    accentBarClass: 'bg-cyan-500',
    progressBarClass: 'bg-cyan-500',
    iconTileClass: 'bg-cyan-100 border-cyan-200 dark:bg-cyan-500/15 dark:border-cyan-500/30',
    iconClass: 'text-cyan-700 dark:text-cyan-300',
    badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
    cardTintClass: 'border-cyan-300/80 dark:border-cyan-500/35',
    primaryButtonClass: 'bg-cyan-600 text-white hover:bg-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-200 dark:hover:bg-cyan-500/30',
  },
  success: {
    badgeLabel: null,
    livePulse: false,
    accentBarClass: 'bg-teal-500',
    progressBarClass: 'bg-teal-500',
    iconTileClass: 'bg-teal-100 border-teal-200 dark:bg-teal-500/15 dark:border-teal-500/30',
    iconClass: 'text-teal-700 dark:text-teal-300',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
    cardTintClass: 'border-teal-300/70 dark:border-teal-500/30',
    primaryButtonClass: 'bg-teal-600 text-white hover:bg-teal-700 dark:bg-teal-500/20 dark:text-teal-200 dark:hover:bg-teal-500/30',
  },
  error: {
    badgeLabel: null,
    livePulse: false,
    accentBarClass: 'bg-rose-500',
    progressBarClass: 'bg-rose-500',
    iconTileClass: 'bg-rose-100 border-rose-200 dark:bg-rose-500/15 dark:border-rose-500/30',
    iconClass: 'text-rose-700 dark:text-rose-400',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    cardTintClass: 'border-rose-300/80 dark:border-rose-500/35',
    primaryButtonClass: 'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500/20 dark:text-rose-200 dark:hover:bg-rose-500/30',
  },
  loading: {
    badgeLabel: null,
    livePulse: false,
    accentBarClass: 'bg-sky-500',
    progressBarClass: 'bg-sky-500',
    iconTileClass: 'bg-sky-100 border-sky-200 dark:bg-sky-500/15 dark:border-sky-500/30',
    iconClass: 'text-sky-700 dark:text-sky-300',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
    cardTintClass: 'border-sky-300/70 dark:border-sky-500/30',
    primaryButtonClass: 'bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500/20 dark:text-sky-200 dark:hover:bg-sky-500/30',
  },
  info: {
    badgeLabel: null,
    livePulse: false,
    accentBarClass: 'bg-cyan-500',
    progressBarClass: 'bg-cyan-500',
    iconTileClass: 'bg-cyan-100 border-cyan-200 dark:bg-cyan-500/15 dark:border-cyan-500/30',
    iconClass: 'text-cyan-700 dark:text-cyan-300',
    badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
    cardTintClass: 'border-cyan-300/70 dark:border-cyan-500/30',
    primaryButtonClass: 'bg-cyan-600 text-white hover:bg-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-200 dark:hover:bg-cyan-500/30',
  },
};

export function resolveToastCategoryKey(
  type: ToastType,
  notificationType?: string,
): ToastCategoryKey {
  if (notificationType) {
    switch (notificationType) {
      case 'live_squad_match':
        return 'live';
      case 'match_finished':
      case 'match_data_processed':
        return 'match';
      case 'fantasy_points_calculated':
      case 'score_posted':
      case 'gameweek_result':
      case 'rank_movement':
      case 'rank_update':
        return 'scoring';
      case 'gameweek_deadline':
      case 'lineup_deadline':
      case 'deadline_reminder':
      case 'deadline':
        return 'deadline';
      case 'price_change':
      case 'transfer_market':
      case 'wildcard_used':
        return 'market';
      case 'player_unavailable':
      case 'player_removed':
        return 'squad';
      case 'league_activity':
      case 'league_result':
      case 'h2h_result':
      case 'parent_welcome':
        return 'league';
      case 'issue_report_status':
        return 'support';
      case 'digest':
        return 'digest';
      default:
        break;
    }
  }
  return type;
}

export function getToastVisualConfig(
  type: ToastType,
  notificationType?: string,
  badgeOverride?: string,
): ToastVisualConfig {
  const categoryKey = resolveToastCategoryKey(type, notificationType);
  const preset = CATEGORY_MAP[categoryKey];
  return {
    categoryKey,
    ...preset,
    badgeLabel: badgeOverride ?? preset.badgeLabel,
  };
}

export function getToastAriaRole(type: ToastType, categoryKey: ToastCategoryKey): 'alert' | 'status' {
  if (type === 'error' || categoryKey === 'deadline' || categoryKey === 'live' || categoryKey === 'squad') {
    return 'alert';
  }
  return 'status';
}

export function formatToastRelativeTime(timestamp?: string, nowMs = Date.now()): string | null {
  if (!timestamp) return null;
  const parsed = new Date(timestamp).getTime();
  if (!Number.isFinite(parsed)) return null;
  const diffSeconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSeconds < 60) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

export type JobCategory = 'sync' | 'scoring' | 'notification' | 'maintenance' | 'reconciliation';

export interface JobMetadata {
  manualStep?: number;
  requires?: string[];
  description: string;
  category: JobCategory;
}

export function formatDateTime(val: string | null | undefined, fallback = '-'): string {
  if (!val) return fallback;
  const d = new Date(val);
  if (isNaN(d.getTime())) return fallback;
  return d.toLocaleString();
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || ms <= 0) return '-';
  if (ms < 1000) return `${ms}ms`;
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSecs = seconds % 60;
  return `${minutes}m ${remainingSecs}s`;
}

export function formatNextRun(val: string | null | undefined): string {
  if (!val) return 'Manual only';
  if (val.startsWith('Cron:')) {
    return val;
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) {
    return val;
  }
  const diffMs = d.getTime() - Date.now();
  if (diffMs > 0) {
    const diffMins = Math.round(diffMs / 60000);
    if (diffMins < 60) {
      return `in ${diffMins}m (${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
    }
    const diffHours = Math.floor(diffMins / 60);
    const remMins = diffMins % 60;
    return `in ${diffHours}h ${remMins}m`;
  }
  return d.toLocaleString();
}

export const JOB_METADATA: Record<string, JobMetadata> = {
  'sync-teams': {
    manualStep: 1,
    requires: [],
    description: 'Pulls pro team roster data from STRATZ / OpenDota. Must run before everything else.',
    category: 'sync',
  },
  'sync-players': {
    manualStep: 2,
    requires: ['sync-teams'],
    description: 'Syncs all professional players and links them to their teams.',
    category: 'sync',
  },
  'discover-tournaments': {
    manualStep: 3,
    requires: ['sync-teams'],
    description: 'Discovers active tournaments and attaches them to the current season.',
    category: 'sync',
  },
  'fetch-matches': {
    manualStep: 4,
    requires: ['discover-tournaments'],
    description: 'Fetches match headers for all active tournaments and assigns them to gameweeks.',
    category: 'sync',
  },
  'fetch-match-details': {
    manualStep: 5,
    requires: ['fetch-matches'],
    description: 'Fetches per-player stats for each completed match to power fantasy scoring.',
    category: 'sync',
  },
  'track-roster-changes': {
    manualStep: 6,
    requires: ['sync-players', 'sync-teams'],
    description: 'Detects team transfers and player availability changes since the last sync.',
    category: 'sync',
  },
  'process-completed-matches': {
    manualStep: 7,
    requires: ['fetch-match-details'],
    description: 'Converts match player stats into player performances and evaluates bench substitutions.',
    category: 'scoring',
  },
  'calculate-fantasy-scores': {
    manualStep: 8,
    requires: ['process-completed-matches'],
    description: 'Calculates full deterministic fantasy point breakdowns for all player performances.',
    category: 'scoring',
  },
  'recalculate-gameweeks': {
    manualStep: 9,
    requires: ['calculate-fantasy-scores'],
    description: 'Aggregates fantasy points per player per gameweek. Runs after match details are in.',
    category: 'scoring',
  },
  'recalculate-leagues': {
    manualStep: 10,
    requires: ['recalculate-gameweeks'],
    description: 'Updates classic and head-to-head league standings and match records.',
    category: 'scoring',
  },
  'calculate-global-rankings': {
    manualStep: 11,
    requires: ['recalculate-leagues'],
    description: 'Recomputes global season leaderboard standings across all users.',
    category: 'scoring',
  },
  'update-player-prices': {
    manualStep: 12,
    requires: ['calculate-fantasy-scores'],
    description: 'Recalculates prices for the latest closed gameweek using fantasy points and a smaller ownership adjustment. Safe to rerun without compounding.',
    category: 'scoring',
  },
  'transition-gameweeks': {
    description: 'Auto-closes gameweeks when their deadline passes. Runs every 5 min in production.',
    category: 'maintenance',
  },
  'backfill-placeholder-players': {
    description: 'Queries OpenDota to resolve real player names, avatars, and roles for placeholder player records.',
    category: 'maintenance',
  },
  'backfill-team-logos': {
    description: 'Fetches missing team logos from the matching provider. Scheduled runs process a small batch; a manual run continues through all missing-logo teams.',
    category: 'maintenance',
  },
  'purge-inactive-data': {
    requires: ['sync-players', 'sync-teams'],
    description: 'Permanently removes players absent from provider data for 7+ days and empty teams. Automatically refunds fantasy squad budgets, clears captain assignments, and notifies owners.',
    category: 'maintenance',
  },
  'purge-interaction-telemetry': {
    description: 'Deletes detailed interaction telemetry older than 7 days and minute-level summaries older than 180 days to limit stored telemetry while retaining long-term aggregate trends.',
    category: 'maintenance',
  },
  'auto-resolve-conflicts': {
    manualStep: 13,
    requires: ['sync-players', 'sync-teams'],
    description: 'Automatically resolves high-confidence data conflicts in data_conflicts using provider precedence and field confidence scores. Applies the winning value directly to professional_players or professional_teams and marks each row resolved. Safe to re-run.',
    category: 'reconciliation',
  },
  'send-deadline-notifications': {
    description: 'Pushes gameweek deadline reminder notifications to users.',
    category: 'notification',
  },
  'send-price-change-notifications': {
    description: 'Alerts users when their owned players have a price change.',
    category: 'notification',
  },
  'send-rank-notifications': {
    description: 'Notifies users of significant rank changes after scoring.',
    category: 'notification',
  },
  'send-unavailable-player-notifications': {
    description: 'Alerts users to swap out players in their squad who have become unavailable, inactive, or benched.',
    category: 'notification',
  },
};

export const CATEGORY_COLOURS: Record<string, string> = {
  sync:            'border-amber-500/30 bg-amber-500/10 text-amber-300',
  scoring:         'border-sky-500/30 bg-sky-500/10 text-sky-300',
  notification:    'border-violet-500/30 bg-violet-500/10 text-violet-300',
  maintenance:     'border-slate-600/60 bg-slate-800/40 text-slate-400',
  reconciliation:  'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
};

export const CATEGORY_LABELS: Record<string, string> = {
  sync:            'Data Sync',
  scoring:         'Scoring',
  notification:    'Notifications',
  maintenance:     'Maintenance',
  reconciliation:  'Reconciliation',
};

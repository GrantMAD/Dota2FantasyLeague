'use client';

import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Play,
  RotateCw,
  Zap,
  Terminal,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Calendar,
  Layers,
  Activity,
  AlertOctagon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { useAccessibleDialog } from '@/components/use-accessible-dialog';

function formatDateTime(val: string | null | undefined, fallback = '-'): string {
  if (!val) return fallback;
  const d = new Date(val);
  if (isNaN(d.getTime())) return fallback;
  return d.toLocaleString();
}

function formatDuration(ms: number | null | undefined): string {
  if (ms == null || ms <= 0) return '-';
  if (ms < 1000) return `${ms}ms`;
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSecs = seconds % 60;
  return `${minutes}m ${remainingSecs}s`;
}

function formatNextRun(val: string | null | undefined): string {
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

// ---------------------------------------------------------------------------
// Static metadata: manual run order, dependencies, and descriptions
// ---------------------------------------------------------------------------
const JOB_METADATA: Record<string, {
  manualStep?: number;      // 1-6 for the ordered data-sync jobs; undefined = auto-only
  requires?: string[];      // job names that must run first
  description: string;      // short human description
  category: 'sync' | 'scoring' | 'notification' | 'maintenance' | 'reconciliation';
}> = {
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

const CATEGORY_COLOURS: Record<string, string> = {
  sync:            'border-amber-500/30 bg-amber-500/10 text-amber-300',
  scoring:         'border-sky-500/30 bg-sky-500/10 text-sky-300',
  notification:    'border-violet-500/30 bg-violet-500/10 text-violet-300',
  maintenance:     'border-slate-600/60 bg-slate-800/40 text-slate-400',
  reconciliation:  'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
};

const CATEGORY_LABELS: Record<string, string> = {
  sync:            'Data Sync',
  scoring:         'Scoring',
  notification:    'Notifications',
  maintenance:     'Maintenance',
  reconciliation:  'Reconciliation',
};

interface JobResultSummary {
  created?: number;
  updated?: number;
  skipped?: number;
  errors?: string[] | number;
  duration?: number;
  [key: string]: unknown;
}

interface JobStatus {
  job_name: string;
  schedule?: string | null;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'skipped';
  last_run: string | null;
  last_duration_ms: number | null;
  next_run: string | null;
  metadata?: Record<string, unknown> | null;
}

interface RawJobStatus {
  name?: string;
  job_name?: string;
  schedule?: string | null;
  status?: string | { status?: string; startedAt?: string | null; duration?: number | null; result?: Record<string, unknown> | null };
  last_run?: string | null;
  last_duration_ms?: number | null;
  next_run?: string | null;
  metadata?: Record<string, unknown> | null;
}

interface FailedJob {
  id: string;
  job_name: string;
  error_message: string;
  retry_count: number;
  next_retry_at: string | null;
  is_dead_letter: boolean;
  started_at: string;
}

export default function DataJobsPage() {
  const toast = useToast();
  const [jobs, setJobs] = useState<JobStatus[]>([]);
  const [failedJobs, setFailedJobs] = useState<FailedJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runningJobs, setRunningJobs] = useState<Record<string, boolean>>({});
  const [retrying, setRetrying] = useState<string | null>(null);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);
  const purgeCloseRef = useRef<HTMLButtonElement>(null);
  const purgeDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: showPurgeConfirm,
    onClose: () => setShowPurgeConfirm(false),
    initialFocusRef: purgeCloseRef,
  });

  async function getAuthHeaders(): Promise<Record<string, string>> {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      
      if (token) {
        return {
          Authorization: `Bearer ${token}`,
        };
      }
    } catch {
      // ignore
    }
    return {};
  }

  async function fetchJobStatus(silent = false) {
    if (!silent) setRefreshing(true);
    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetchWithAuth('/api/admin/jobs/status', {
        headers: { ...authHeaders },
      });
      if (response.ok) {
        const data = await response.json();
        const rawJobs = data.jobs || [];
        const normalizedJobs: JobStatus[] = (rawJobs as RawJobStatus[]).map((j) => {
          const statusObj = typeof j.status === 'object' && j.status !== null ? j.status : null;
          const statusStr = typeof j.status === 'string' ? j.status : statusObj?.status;
          return {
            job_name: j.name || j.job_name || 'unknown_job',
            schedule: j.schedule || null,
            status: (statusStr as JobStatus['status']) || 'idle',
            last_run: statusObj?.startedAt || j.last_run || null,
            last_duration_ms: statusObj?.duration || j.last_duration_ms || null,
            next_run: j.next_run || (j.schedule ? `Cron: ${j.schedule}` : null),
            metadata: statusObj?.result || j.metadata || null,
          };
        });
        setJobs(normalizedJobs);
      }
    } catch (error) {
      console.error('Failed to fetch job status:', error);
    } finally {
      if (!silent) setRefreshing(false);
      setLoading(false);
    }
  }

  async function fetchFailedJobs() {
    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetchWithAuth('/api/admin/jobs/failed', {
        headers: { ...authHeaders },
      });
      if (response.ok) {
        const data = await response.json();
        setFailedJobs(data.failedJobs || []);
      }
    } catch {
      // Silently fail if endpoint not ready
    }
  }

  // Polling keeps the admin job dashboard synchronized with external job state.
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
  useEffect(() => {
    void fetchJobStatus();
    void fetchFailedJobs();
    const interval = setInterval(() => {
      void fetchJobStatus(true);
      void fetchFailedJobs();
    }, 8000);
    return () => clearInterval(interval);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  function handleTriggerClick(jobName: string) {
    if (jobName === 'purge-inactive-data') {
      setShowPurgeConfirm(true);
    } else {
      void triggerJob(jobName);
    }
  }

  async function triggerJob(jobName: string) {
    setRunningJobs((prev) => ({ ...prev, [jobName]: true }));
    toast.info('Job Triggered', `Job ${jobName} has been queued.`);
    try {
      const authHeaders = await getAuthHeaders();
      if (jobName === 'backfill-team-logos') {
        let afterId = 0;
        let hasMore = true;
        let updated = 0;
        let skipped = 0;

        while (hasMore) {
          const response = await fetchWithAuth('/api/admin/jobs/run', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ job_name: jobName, batchSize: 4, afterId }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(data.error || `Job ${jobName} execution returned an error.`);
          }

          const batchResult = data.result?.result as {
            success?: boolean;
            updated?: number;
            skipped?: number;
            hasMore?: boolean;
            nextAfterId?: number;
            errors?: string[];
          } | undefined;
          if (!batchResult?.success) {
            throw new Error(batchResult?.errors?.join('; ') || `Job ${jobName} batch failed.`);
          }

          updated += batchResult.updated ?? 0;
          skipped += batchResult.skipped ?? 0;
          if (batchResult.hasMore) {
            const nextAfterId = batchResult.nextAfterId;
            if (typeof nextAfterId !== 'number' || !Number.isSafeInteger(nextAfterId) || nextAfterId <= afterId) {
              throw new Error('Logo backfill batch did not advance to the next team.');
            }
            afterId = nextAfterId;
          }
          hasMore = Boolean(batchResult.hasMore);
        }

        toast.success('Job Complete', `Logo backfill finished: ${updated} updated, ${skipped} still unavailable.`);
      } else if (jobName === 'process-completed-matches') {
        let hasMore = true;
        let totalMatches = 0;
        let totalPerformances = 0;
        let iterations = 0;
        const maxIterations = 20;

        while (hasMore && iterations < maxIterations) {
          iterations++;
          const response = await fetchWithAuth('/api/admin/jobs/run', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ job_name: jobName, matchLimit: 50 }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(data.error || `Job ${jobName} execution returned an error.`);
          }

          const batchResult = data.result?.result as {
            success?: boolean;
            matchesProcessed?: number;
            performancesCreated?: number;
            hasMore?: boolean;
            errors?: string[];
          } | undefined;

          if (!batchResult?.success) {
            throw new Error(batchResult?.errors?.join('; ') || `Job ${jobName} batch failed.`);
          }

          totalMatches += batchResult.matchesProcessed ?? 0;
          totalPerformances += batchResult.performancesCreated ?? 0;
          hasMore = Boolean(batchResult.hasMore);

          if (!batchResult.matchesProcessed || batchResult.matchesProcessed === 0) {
            break;
          }
        }

        toast.success(
          'Processing Complete',
          `Completed matches processed: ${totalMatches} matches, ${totalPerformances} performances saved across ${iterations} batch(es).`
        );
      } else if (jobName === 'calculate-fantasy-scores') {
        let hasMore = true;
        let totalProcessed = 0;
        let totalScored = 0;

        while (hasMore) {
          const response = await fetchWithAuth('/api/admin/jobs/run', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ job_name: jobName, matchLimit: 50 }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(data.error || `Job ${jobName} execution returned an error.`);
          }

          const batchResult = data.result?.result as {
            success?: boolean;
            matchesProcessed?: number;
            scoresCalculated?: number;
            hasMore?: boolean;
            errors?: string[];
          } | undefined;

          if (!batchResult?.success) {
            throw new Error(batchResult?.errors?.join('; ') || `Job ${jobName} batch failed.`);
          }

          totalProcessed += batchResult.matchesProcessed ?? 0;
          totalScored += batchResult.scoresCalculated ?? 0;
          hasMore = Boolean(batchResult.hasMore);

          if (!batchResult.matchesProcessed || batchResult.matchesProcessed === 0) {
            break;
          }
        }

        toast.success(
          'Scoring Complete',
          `Fantasy scores calculated: ${totalProcessed} matches processed, ${totalScored} player scores saved.`
        );
      } else if (jobName === 'fetch-matches') {
        let hasMore = true;
        let totalFetched = 0;
        let totalUpdated = 0;
        let iterations = 0;
        const maxIterations = 10;

        while (hasMore && iterations < maxIterations) {
          iterations++;
          const response = await fetchWithAuth('/api/admin/jobs/run', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ job_name: jobName, tournamentLimit: 2 }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(data.error || `Job ${jobName} failed to start.`);
          }

          const batchResult = data.result?.result as {
            fetched?: number;
            updated?: number;
            hasMore?: boolean;
            errors?: string[];
          } | undefined;

          if (batchResult?.errors && batchResult.errors.length > 0) {
            console.warn(`[fetch-matches] batch errors:`, batchResult.errors);
          }

          totalFetched += batchResult?.fetched ?? 0;
          totalUpdated += batchResult?.updated ?? 0;
          hasMore = Boolean(batchResult?.hasMore);
        }

        toast.success(
          'Matches Ingestion Complete',
          `Tournaments synced: ${totalFetched} matches fetched, ${totalUpdated} matches updated across ${iterations} batches.`
        );
      } else if (jobName === 'fetch-match-details') {
        let hasMore = true;
        let totalFetched = 0;
        let totalScored = 0;
        let iterations = 0;
        const maxIterations = 20;

        while (hasMore && iterations < maxIterations) {
          iterations++;
          const response = await fetchWithAuth('/api/admin/jobs/run', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ job_name: jobName, matchLimit: 15 }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(data.error || `Job ${jobName} failed to start.`);
          }

          const batchResult = data.result?.result as {
            fetched?: number;
            scored?: number;
            hasMore?: boolean;
            remainingCount?: number;
            errors?: string[];
          } | undefined;

          if (batchResult?.errors && batchResult.errors.length > 0) {
            console.warn(`[fetch-match-details] batch errors:`, batchResult.errors);
          }

          totalFetched += batchResult?.fetched ?? 0;
          totalScored += batchResult?.scored ?? 0;
          hasMore = Boolean(batchResult?.hasMore);
        }

        toast.success(
          'Match Details Sync Complete',
          `Match details synced: ${totalFetched} matches processed, ${totalScored} player stats recorded across ${iterations} batches.`
        );
      } else {
        const response = await fetchWithAuth('/api/admin/jobs/run', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({ job_name: jobName }),
        });
        if (response.ok) {
          toast.success('Job Complete', `Job ${jobName} finished successfully.`);
        } else {
          const errData = await response.json().catch(() => ({}));
          toast.error('Job Failed', errData.error || `Job ${jobName} execution returned an error.`);
        }
      }
      await fetchJobStatus(true);
      await fetchFailedJobs();
    } catch (error) {
      console.error('Failed to trigger job:', error);
      toast.error('Job Error', `Failed to connect or trigger ${jobName}.`);
    } finally {
      setRunningJobs((prev) => ({ ...prev, [jobName]: false }));
    }
  }

  async function retryJob(jobId: string, jobName: string) {
    setRetrying(jobId);
    toast.info('Retrying Job', `Attempting retry for ${jobName}...`);
    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetchWithAuth('/api/admin/jobs/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ job_name: jobName }),
      });
      if (response.ok) {
        toast.success('Retry Succeeded', `Job ${jobName} executed successfully.`);
      } else {
        toast.error('Retry Failed', `Could not complete retry for ${jobName}.`);
      }
      await fetchFailedJobs();
      await fetchJobStatus(true);
    } catch (error) {
      console.error('Failed to retry job:', error);
      toast.error('Retry Error', `Network error retrying ${jobName}.`);
    } finally {
      setRetrying(null);
    }
  }

  // Summary counts
  const totalJobs = jobs.length;
  const runningCount = jobs.filter((j) => j.status === 'running' || runningJobs[j.job_name]).length;
  const completedCount = jobs.filter((j) => j.status === 'completed').length;
  const failedCount = jobs.filter((j) => j.status === 'failed').length + failedJobs.length;

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 pb-12" aria-busy="true" aria-label="Loading scheduled jobs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="h-8 w-64 animate-pulse rounded bg-slate-700/60" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-slate-700/40" />
          </div>
          <div className="h-10 w-32 animate-pulse rounded-lg bg-slate-700/50" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4">
              <div className="h-3 w-24 animate-pulse rounded bg-slate-700/60" />
              <div className="mt-3 h-8 w-14 animate-pulse rounded bg-slate-700/50" />
              <div className="mt-2 h-3 w-32 max-w-full animate-pulse rounded bg-slate-700/40" />
            </div>
          ))}
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/60">
          <div className="border-b border-slate-800 p-5">
            <div className="h-5 w-40 animate-pulse rounded bg-slate-700/60" />
          </div>
          <div className="space-y-4 p-5">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="h-4 w-44 animate-pulse rounded bg-slate-700/50" />
                  <div className="h-3 w-64 max-w-full animate-pulse rounded bg-slate-700/40" />
                </div>
                <div className="h-8 w-24 animate-pulse rounded bg-slate-700/40" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-400 shadow-inner">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">Data Ingestion Engine</h1>
              <p className="text-xs text-slate-400">Manage and orchestrate live Dota 2 sync pipelines and background tasks</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              fetchJobStatus();
              fetchFailedJobs();
            }}
            disabled={refreshing}
            className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-semibold text-slate-200 shadow-sm transition hover:bg-slate-700 hover:text-white disabled:opacity-50"
          >
            <RotateCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
            {refreshing ? 'Syncing...' : 'Refresh Status'}
          </button>
        </div>
      </div>

      {/* Top Metrics Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">Total Pipelines</span>
            <Layers className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{totalJobs}</div>
          <span className="text-[11px] text-slate-400">Registered background workers</span>
        </div>

        <div className="rounded-xl border border-blue-500/20 bg-blue-950/20 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-blue-400">Active</span>
            <Activity className={`h-4 w-4 text-blue-400 ${runningCount > 0 ? 'animate-pulse' : ''}`} />
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-300">{runningCount}</div>
          <span className="text-[11px] text-blue-400/80">{runningCount > 0 ? 'Processing data...' : 'All idle'}</span>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-emerald-400">Healthy</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-300">{completedCount}</div>
          <span className="text-[11px] text-emerald-400/80">Completed last run successfully</span>
        </div>

        <div className="rounded-xl border border-rose-500/20 bg-rose-950/20 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-rose-400">Alerts</span>
            <AlertOctagon className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-300">{failedCount}</div>
          <span className="text-[11px] text-rose-400/80">{failedCount > 0 ? 'Action required' : 'No dead letters'}</span>
        </div>
      </div>

      {/* Dead-Letter / Retries Section */}
      {failedJobs.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-rose-900/40 bg-rose-950/20 shadow-md">
          <div className="border-b border-rose-900/30 bg-rose-900/20 px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-400" />
                <h2 className="text-sm font-semibold text-rose-200">
                  Failed & Dead-Letter Executions ({failedJobs.length})
                </h2>
              </div>
              <span className="text-xs text-rose-400/80">Requires inspection</span>
            </div>
          </div>
          <div className="divide-y divide-rose-900/20">
            {failedJobs.map((fj) => (
              <div key={fj.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium text-white">{fj.job_name}</span>
                    {fj.is_dead_letter ? (
                      <span className="rounded bg-rose-950 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-300 border border-rose-800">
                        Dead Letter
                      </span>
                    ) : (
                      <span className="rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-800">
                        Retry {fj.retry_count}/3
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 font-mono text-xs text-rose-300/80">{fj.error_message}</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => retryJob(fj.id, fj.job_name)}
                    disabled={retrying === fj.id}
                    className="flex items-center gap-1.5 rounded-lg border border-rose-700/50 bg-rose-900/40 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-800 disabled:opacity-50"
                  >
                    <RotateCw className={`h-3.5 w-3.5 ${retrying === fj.id ? 'animate-spin' : ''}`} />
                    {retrying === fj.id ? 'Retrying...' : 'Retry Pipeline'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Jobs Grid / List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Available Pipelines</h2>
          <span className="text-xs text-slate-400">Automatic background sync enabled in production</span>
        </div>

        {/* Manual run order banner */}
        <div className="rounded-xl border border-amber-500/20 bg-amber-950/10 px-4 py-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/20">
              <span className="text-[10px] font-bold text-amber-400">i</span>
            </div>
            <div className="w-full">
              <p className="text-xs font-semibold text-amber-300">Manual initialisation order</p>
              <p className="mt-0.5 text-xs text-slate-400">
                When seeding or updating after new matches, trigger jobs in step order. Wait for each to show{' '}
                <span className="font-semibold text-emerald-400">Success</span> before running the next.
              </p>
              
              {/* Phase 1: Data Ingestion */}
              <div className="mt-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">Phase 1: Data Ingestion</span>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[1, 2, 3, 4, 5, 6].map((n) => {
                    const jobName = Object.entries(JOB_METADATA).find(([, m]) => m.manualStep === n)?.[0];
                    return jobName ? (
                      <span key={n} className="inline-flex items-center gap-1 rounded-md border border-amber-500/20 bg-amber-950/30 px-2 py-0.5 font-mono text-amber-300">
                        <span className="font-bold text-amber-400">{n}.</span> {jobName}
                      </span>
                    ) : null;
                  })}
                </div>
              </div>

              {/* Phase 2: Scoring & Standings */}
              <div className="mt-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-400/80">Phase 2: Scoring &amp; Standings</span>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[7, 8, 9, 10, 11, 12].map((n) => {
                    const jobName = Object.entries(JOB_METADATA).find(([, m]) => m.manualStep === n)?.[0];
                    return jobName ? (
                      <span key={n} className="inline-flex items-center gap-1 rounded-md border border-purple-500/20 bg-purple-950/30 px-2 py-0.5 font-mono text-purple-300">
                        <span className="font-bold text-purple-400">{n}.</span> {jobName}
                      </span>
                    ) : null;
                  })}
                </div>
              </div>

              {/* Phase 3: Reconciliation */}
              <div className="mt-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400/80">Phase 3: Reconciliation</span>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[13].map((n) => {
                    const jobName = Object.entries(JOB_METADATA).find(([, m]) => m.manualStep === n)?.[0];
                    return jobName ? (
                      <span key={n} className="inline-flex items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-950/30 px-2 py-0.5 font-mono text-emerald-300">
                        <span className="font-bold text-emerald-400">{n}.</span> {jobName}
                      </span>
                    ) : null;
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {jobs.length === 0 ? (
          <div className="flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-8 text-center">
            <Clock className="h-8 w-8 text-slate-600" />
            <p className="mt-2 text-sm text-slate-400">No data jobs registered</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {[...jobs].sort((a, b) => {
              const stepA = JOB_METADATA[a.job_name]?.manualStep ?? 999;
              const stepB = JOB_METADATA[b.job_name]?.manualStep ?? 999;
              return stepA - stepB;
            }).map((job) => (
              <JobCard
                key={job.job_name}
                job={job}
                isLocallyRunning={Boolean(runningJobs[job.job_name])}
                onTrigger={() => handleTriggerClick(job.job_name)}
                disabled={refreshing}
                jobMeta={JOB_METADATA[job.job_name]}
              />
            ))}
          </div>
        )}
      </div>

      {/* Schedule Reference Card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <Calendar className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-white">Automated Schedule Manifest</h3>
        </div>
        <p className="text-xs text-slate-400 mb-3">
          In production all jobs below run automatically via cron-jobs.org — no manual intervention required.
          The times listed are UTC. Manual triggers above are only needed when seeding a new environment or
          forcing an out-of-cycle refresh.
        </p>
        <div className="space-y-3 text-xs">

          {/* Data Sync */}
          <div className="rounded-lg border border-amber-500/20 bg-amber-950/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400/70 mb-2">Data Sync</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-amber-300">sync-players</div>
                <div className="mt-0.5 text-slate-400">Daily 03:00 UTC &mdash; pro player roster ingest</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-amber-300">sync-teams</div>
                <div className="mt-0.5 text-slate-400">Daily 03:15 UTC &mdash; pro team roster ingest</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-amber-300">discover-tournaments</div>
                <div className="mt-0.5 text-slate-400">Hourly at :02 UTC &mdash; league &amp; event discovery</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-amber-300">fetch-matches</div>
                <div className="mt-0.5 text-slate-400">Every 15 min (:00, :15, :30, :45) &mdash; match header batch ingest</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-amber-300">fetch-match-details</div>
                <div className="mt-0.5 text-slate-400">Every 30 min (:12, :42) &mdash; per-player stat breakdown</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-amber-300">track-roster-changes</div>
                <div className="mt-0.5 text-slate-400">Daily 02:00 UTC &mdash; transfer window auditing</div>
              </div>
            </div>
          </div>

          {/* Scoring */}
          <div className="rounded-lg border border-purple-500/20 bg-purple-950/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-purple-400/70 mb-2">Scoring &amp; Standings</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-purple-300">transition-gameweeks</div>
                <div className="mt-0.5 text-slate-400">Every 5 min (:00, :05, :10...) &mdash; closes GWs at deadline</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-purple-300">process-completed-matches</div>
                <div className="mt-0.5 text-slate-400">Hourly at :45 UTC &mdash; stats to performances</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-purple-300">calculate-fantasy-scores</div>
                <div className="mt-0.5 text-slate-400">Hourly at :50 UTC &mdash; full point breakdowns</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-purple-300">recalculate-gameweeks</div>
                <div className="mt-0.5 text-slate-400">Hourly at :55 UTC &mdash; aggregates GW totals</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-purple-300">recalculate-leagues</div>
                <div className="mt-0.5 text-slate-400">Hourly at :00 UTC &mdash; classic &amp; H2H standings</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-purple-300">calculate-global-rankings</div>
                <div className="mt-0.5 text-slate-400">Hourly at :05 UTC &mdash; global leaderboard</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-purple-300">update-player-prices</div>
                <div className="mt-0.5 text-slate-400">Every 10 min (:06, :16, :26...) &mdash; form &amp; ownership pricing</div>
              </div>
            </div>
          </div>

          {/* Notifications */}
          <div className="rounded-lg border border-violet-500/20 bg-violet-950/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-violet-400/70 mb-2">Notifications</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-violet-300">send-deadline-notifications</div>
                <div className="mt-0.5 text-slate-400">Every 15 min (:01, :16, :31, :46) &mdash; approaching GW deadline alerts</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-violet-300">send-price-change-notifications</div>
                <div className="mt-0.5 text-slate-400">Every 15 min (:08, :23, :38, :53) &mdash; price change alerts</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-violet-300">send-rank-notifications</div>
                <div className="mt-0.5 text-slate-400">Hourly at :10 UTC &mdash; rank change alerts</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-violet-300">send-unavailable-player-notifications</div>
                <div className="mt-0.5 text-slate-400">Every 30 min (:14, :44) &mdash; inactive player alerts</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-violet-300">process-push-receipts</div>
                <div className="mt-0.5 text-slate-400">Every 15 min (:07, :22, :37, :52) &mdash; purge invalid push tokens</div>
              </div>
            </div>
          </div>

          {/* Maintenance & Reconciliation */}
          <div className="rounded-lg border border-slate-600/30 bg-slate-900/30 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400/70 mb-2">Maintenance &amp; Reconciliation</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-emerald-300">auto-resolve-conflicts</div>
                <div className="mt-0.5 text-slate-400">Daily 03:45 UTC &mdash; auto-resolves provider conflicts</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-slate-300">purge-inactive-data</div>
                <div className="mt-0.5 text-slate-400">Weekly Sun 04:00 UTC &mdash; removes orphaned records</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-slate-300">purge-interaction-telemetry</div>
                <div className="mt-0.5 text-slate-400">Daily 04:15 UTC &mdash; trims telemetry records</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-slate-300">backfill-team-logos</div>
                <div className="mt-0.5 text-slate-400">Daily 05:30 UTC &mdash; resolves missing team logos</div>
              </div>
              <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="font-mono font-medium text-slate-300">backfill-placeholder-players</div>
                <div className="mt-0.5 text-slate-400">Daily 06:00 UTC &mdash; resolves placeholder names</div>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Purge Inactive Data Confirmation Dialog */}
      {showPurgeConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div
            ref={purgeDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="purge-confirm-title"
            tabIndex={-1}
            className="w-full max-w-md rounded-xl border border-red-500/40 bg-slate-900 p-6 shadow-2xl"
          >
            <div className="flex items-center gap-3 text-red-400">
              <AlertOctagon className="h-6 w-6" />
              <h3 id="purge-confirm-title" className="text-lg font-bold text-white">Confirm Data Purge</h3>
            </div>
            <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
              <p>
                This job will <strong>permanently delete</strong> players who have been inactive/absent for 7+ days, as well as teams with no remaining players or recent matches.
              </p>
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-amber-200">
                <p className="font-semibold text-amber-400">Automated Squad Compensation &amp; Safety:</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-amber-200/90">
                  <li>Affected squad slots will be cleared and the player&apos;s full market value refunded to user budgets.</li>
                  <li>Captain and vice-captain assignments for deleted players will be safely unset.</li>
                  <li>Owners will receive an in-app notification explaining the removal and refund.</li>
                </ul>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                ref={purgeCloseRef}
                type="button"
                aria-label="Cancel data purge"
                onClick={() => setShowPurgeConfirm(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPurgeConfirm(false);
                  void triggerJob('purge-inactive-data');
                }}
                className="rounded-lg border border-red-500/50 bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-md transition hover:bg-red-500"
              >
                Confirm &amp; Run Purge
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// Sub-component: Job Card with Compact Summary & Collapsible Logs
// -------------------------------------------------------------

interface JobCardProps {
  job: JobStatus;
  isLocallyRunning: boolean;
  onTrigger: () => void;
  disabled: boolean;
  jobMeta?: typeof JOB_METADATA[string];
}

function JobCard({ job, isLocallyRunning, onTrigger, disabled, jobMeta }: JobCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const isRunning = job.status === 'running' || isLocallyRunning;
  const isCompleted = job.status === 'completed' && !isLocallyRunning;
  const isFailed = job.status === 'failed' && !isLocallyRunning;
  const isSkipped = job.status === 'skipped' && !isLocallyRunning;

  // Extract structured metadata summary if available
  const meta = (job.metadata || {}) as JobResultSummary;
  const createdCount = typeof meta.created === 'number' ? meta.created : null;
  const updatedCount = typeof meta.updated === 'number' ? meta.updated : null;
  const skippedCount = typeof meta.skipped === 'number' ? meta.skipped : null;
  
  let errorCount = 0;
  if (Array.isArray(meta.errors)) {
    errorCount = meta.errors.length;
  } else if (typeof meta.errors === 'number') {
    errorCount = meta.errors;
  }

  const hasStats = createdCount != null || updatedCount != null || skippedCount != null || errorCount > 0;
  const hasMetadata = job.metadata && Object.keys(job.metadata).length > 0;

  const toast = useToast();

  function copyLogToClipboard() {
    if (!job.metadata) return;
    navigator.clipboard.writeText(JSON.stringify(job.metadata, null, 2));
    setCopied(true);
    toast.success('Copied to Clipboard', `Metadata for ${job.job_name} copied.`);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div
      className={`group rounded-xl border transition-all duration-200 ${
        isRunning
          ? 'border-blue-500/40 bg-slate-900/90 shadow-lg shadow-blue-500/5'
          : isFailed
            ? 'border-rose-800/40 bg-slate-900/80'
            : isCompleted
              ? 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900/80'
              : 'border-slate-800/80 bg-slate-900/40'
      }`}
    >
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Main Info */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {/* Manual step badge */}
              {jobMeta?.manualStep && (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-500/15 text-xs font-bold text-amber-400">
                  {jobMeta.manualStep}
                </span>
              )}

              <span className="font-mono text-base font-semibold text-white tracking-wide">
                {job.job_name}
              </span>

              {/* Category badge */}
              {jobMeta?.category && (
                <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${CATEGORY_COLOURS[jobMeta.category]}`}>
                  {CATEGORY_LABELS[jobMeta.category]}
                </span>
              )}

              {/* Status Badge */}
              {isRunning ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-xs font-semibold text-blue-400">
                  <span className="h-2 w-2 animate-ping rounded-full bg-blue-400" />
                  Running...
                </span>
              ) : isCompleted ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" />
                  Success
                </span>
              ) : isFailed ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-xs font-medium text-rose-400">
                  <AlertTriangle className="h-3 w-3" />
                  Failed
                </span>
              ) : isSkipped ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-400">
                  <Clock className="h-3 w-3" />
                  Skipped — already running
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/60 px-2 py-0.5 text-xs font-medium text-slate-400">
                  <Clock className="h-3 w-3" />
                  Idle
                </span>
              )}

              {/* Schedule Tag */}
              {job.schedule && (
                <span className="rounded border border-slate-700/60 bg-slate-800/40 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                  {job.schedule}
                </span>
              )}
            </div>

            {/* Description & dependency hints */}
            {jobMeta && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                {jobMeta.description && (
                  <p className="text-xs text-slate-500">{jobMeta.description}</p>
                )}
                {jobMeta.requires && jobMeta.requires.length > 0 && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="shrink-0">Requires:</span>
                    {jobMeta.requires.map((dep) => (
                      <span key={dep} className="rounded border border-amber-800/40 bg-amber-950/30 px-1.5 py-0.5 font-mono text-amber-400/80">
                        {dep}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quick Metrics Bar: Last Run, Duration, Next Run */}
            <div className="mt-3 flex flex-wrap items-center gap-y-1 gap-x-6 text-xs text-slate-400">
              <div>
                <span className="text-slate-400">Last Run:</span>{' '}
                <span className="font-mono text-slate-200">{formatDateTime(job.last_run, 'Never')}</span>
              </div>
              <div>
                <span className="text-slate-400">Duration:</span>{' '}
                <span className="font-mono text-slate-200">{formatDuration(job.last_duration_ms)}</span>
              </div>
              <div>
                <span className="text-slate-400">Next Scheduled:</span>{' '}
                <span className="font-mono text-slate-200">{formatNextRun(job.next_run)}</span>
              </div>
            </div>

            {/* Result Stats Chips (Created, Updated, Skipped, Errors) */}
            {hasStats && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {createdCount != null && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-950/40 px-2 py-0.5 text-xs font-medium text-emerald-300">
                    <span className="font-bold">+{createdCount.toLocaleString()}</span> created
                  </span>
                )}
                {updatedCount != null && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/20 bg-sky-950/40 px-2 py-0.5 text-xs font-medium text-sky-300">
                    <span className="font-bold">+{updatedCount.toLocaleString()}</span> updated
                  </span>
                )}
                {skippedCount != null && skippedCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/40 px-2 py-0.5 text-xs text-slate-400">
                    <span className="font-bold">{skippedCount.toLocaleString()}</span> skipped
                  </span>
                )}
                {errorCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-950/40 px-2 py-0.5 text-xs font-medium text-rose-300">
                    <AlertTriangle className="h-3 w-3 text-rose-400" />
                    <span className="font-bold">{errorCount}</span> errors reported
                  </span>
                ) : null}
              </div>
            )}
          </div>

          {/* Action Area */}
          <div className="flex shrink-0 items-center gap-2 pt-2 sm:pt-0">
            {hasMetadata && (
              <button
                onClick={() => setExpanded(!expanded)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/60 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
                title="Toggle Log Details"
              >
                <Terminal className="h-3.5 w-3.5 text-slate-400" />
                <span>{expanded ? 'Hide Logs' : 'View Logs'}</span>
                {expanded ? (
                  <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
            )}

            <button
              onClick={onTrigger}
              disabled={disabled || isRunning}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-sm transition ${
                isRunning
                  ? 'cursor-not-allowed border border-blue-500/30 bg-blue-900/30 text-blue-300'
                  : 'border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 active:scale-[0.98]'
              } disabled:opacity-50`}
            >
              {isRunning ? (
                <>
                  <RotateCw className="h-3.5 w-3.5 animate-spin text-blue-400" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-amber-400 fill-amber-400/20" />
                  <span>Run Now</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Execution Logs Drawer */}
        {expanded && hasMetadata && (
          <div className="mt-4 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/80 shadow-inner">
            <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/50 px-3 py-1.5">
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                <Terminal className="h-3.5 w-3.5 text-amber-400/80" />
                <span>Execution Output / Metadata</span>
              </div>
              <button
                onClick={copyLogToClipboard}
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white transition"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto p-3 font-mono text-xs text-slate-300 scrollbar-thin scrollbar-thumb-slate-700">
              {Array.isArray(meta.errors) && meta.errors.length > 0 && (
                <div className="mb-3 rounded border border-rose-900/40 bg-rose-950/30 p-2 text-rose-300">
                  <div className="font-semibold text-rose-400 mb-1 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Error Trace ({meta.errors.length}):
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {meta.errors.slice(0, 20).map((err, idx) => (
                      <li key={idx} className="break-all">
                        {typeof err === 'string' ? err : JSON.stringify(err)}
                      </li>
                    ))}
                    {meta.errors.length > 20 && (
                      <li className="italic text-rose-400">
                        ...and {meta.errors.length - 20} more errors (copied in full JSON)
                      </li>
                    )}
                  </ul>
                </div>
              )}

              <pre className="whitespace-pre-wrap break-all text-[11px] text-slate-400">
                {JSON.stringify(job.metadata, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

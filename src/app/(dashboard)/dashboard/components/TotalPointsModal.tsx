'use client';

import { useEffect, useRef, useState } from 'react';
import { Award, Info, X } from 'lucide-react';
import { fetchWithAuth } from '@/lib/fetch-with-auth';
import {
  CATEGORY_ACCENTS,
  POINT_CATEGORIES,
  type GameweekPointsBreakdown,
  type PlayerPointCategories,
} from '@/lib/dashboard-points';
import { useAccessibleDialog } from '@/components/use-accessible-dialog';
import { formatSignedPoints, GameweekContributionsSection } from './GameweekContributionsSection';

interface PointsBreakdown {
  seasonName: string | null;
  totalPoints: number;
  categoryTotals: PlayerPointCategories;
  unitemizedPoints: number;
  currentGameweekId?: number | null;
  gameweeks: GameweekPointsBreakdown[];
}

interface TotalPointsModalProps {
  onClose: () => void;
}

export function TotalPointsModal({ onClose }: TotalPointsModalProps) {
  const [breakdown, setBreakdown] = useState<PointsBreakdown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useAccessibleDialog({ open: true, onClose, initialFocusRef: closeButtonRef });
  const categorySubtotal = breakdown
    ? POINT_CATEGORIES.reduce((sum, [key]) => sum + breakdown.categoryTotals[key], 0)
    : 0;

  useEffect(() => {
    let cancelled = false;
    async function loadBreakdown() {
      try {
        const response = await fetchWithAuth('/api/dashboard/points-breakdown');
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to load your points breakdown.');
        if (!cancelled) setBreakdown(data as PointsBreakdown);
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Failed to load your points breakdown.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadBreakdown();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-80 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 py-8 backdrop-blur-sm sm:items-center animate-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="total-points-title"
        aria-describedby="total-points-description"
        tabIndex={-1}
        className="animate-modal-content my-auto max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--text-primary)] shadow-2xl sm:p-7"
      >
        <header className="mb-6 flex items-start justify-between gap-4">
          <div>
            <div className="mb-1 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
              <Award className="h-4 w-4" aria-hidden="true" />
              Season points
            </div>
            <h2 id="total-points-title" className="text-2xl font-bold text-[var(--text-primary)]">
              Where your points came from
            </h2>
            <p id="total-points-description" className="mt-1 text-sm text-[var(--text-secondary)]">
              {breakdown?.seasonName || 'Season scoring breakdown by category and gameweek.'}
            </p>
          </div>
          <button
            type="button"
            ref={closeButtonRef}
            onClick={onClose}
            aria-label="Close total points breakdown"
            className="rounded-lg p-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {loading ? (
          <div role="status" aria-label="Loading points breakdown" className="space-y-4 py-2">
            <div className="h-24 animate-pulse rounded-xl border border-[var(--border)]/60 bg-[var(--surface-raised)]/40 p-5">
              <div className="h-3 w-24 rounded bg-[var(--surface-muted)]" />
              <div className="mt-3 h-7 w-32 rounded bg-[var(--surface-muted)]" />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="flex h-12 animate-pulse items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)]/40 px-3">
                  <div className="h-3.5 w-24 rounded bg-[var(--surface-muted)]" />
                  <div className="h-4 w-12 rounded bg-[var(--surface-muted)]" />
                </div>
              ))}
            </div>
          </div>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-200">
            {error}
          </div>
        ) : breakdown ? (
          <>
            <div className="mb-6 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-5">
              <div className="text-xs uppercase tracking-wider text-[var(--text-muted)]">Season total</div>
              <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {breakdown.totalPoints.toFixed(2)} pts
              </div>
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                The saved total is built from your gameweek lineup scores, including captain multipliers and applicable chips.
              </p>
            </div>

            <section className="mb-7">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/35 p-4 sm:p-5">
                <header className="mb-4 flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Scoring categories</h3>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">Category subtotal</p>
                  </div>
                  <span className="shrink-0 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                    {formatSignedPoints(categorySubtotal)} pts
                  </span>
                </header>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {POINT_CATEGORIES.map(([key, label], index) => (
                    <div
                      key={key}
                      className="rounded-xl border border-[var(--border)] p-3"
                      style={{
                        background: index % 2 === 0 ? 'var(--surface-raised)' : 'var(--surface)',
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CATEGORY_ACCENTS[key] }} aria-hidden="true" />
                        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
                      </div>
                      <div className="mt-2 font-mono text-lg font-semibold leading-none tabular-nums text-[var(--text-primary)]">
                        {formatSignedPoints(breakdown.categoryTotals[key])}
                        <span className="ml-1.5 font-sans text-xs font-medium text-[var(--text-secondary)]">pts</span>
                      </div>
                    </div>
                  ))}
                </div>
                {Math.abs(breakdown.unitemizedPoints) >= 0.01 && (
                  <div className="mt-4 flex flex-wrap items-start justify-between gap-3 border-t border-dashed border-[var(--border)]/80 pt-4">
                    <div className="flex min-w-0 items-start gap-2">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      <div>
                        <p className="text-sm font-medium text-[var(--text-secondary)]">Unitemized adjustment</p>
                        <p className="mt-1 max-w-xl text-xs leading-5 text-[var(--text-muted)]">
                          Keeps the category subtotal aligned with your saved season total when historical scoring details are incomplete.
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[var(--text-secondary)]">
                      {formatSignedPoints(breakdown.unitemizedPoints)} pts
                    </span>
                  </div>
                )}
              </div>
            </section>

            <GameweekContributionsSection
              gameweeks={breakdown.gameweeks}
              totalPoints={breakdown.totalPoints}
              currentGameweekId={breakdown.currentGameweekId}
            />
          </>
        ) : null}
      </section>
    </div>
  );
}

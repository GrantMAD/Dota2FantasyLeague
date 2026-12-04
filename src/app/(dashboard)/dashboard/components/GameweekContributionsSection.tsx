'use client';

import { useState } from 'react';
import { ChevronDown, Sparkles, Trophy, Zap } from 'lucide-react';
import {
  CATEGORY_ACCENTS,
  POINT_CATEGORIES,
  type GameweekPointsBreakdown,
  type PlayerPointCategories,
  type PointCategory,
} from '@/lib/dashboard-points';

interface GameweekContributionsSectionProps {
  gameweeks: GameweekPointsBreakdown[];
  totalPoints: number;
  currentGameweekId?: number | null;
  initialExpandedPlayerKeys?: string[];
}

const ROLE_BADGE_STYLES: Record<string, { badge: string; bar: string }> = {
  carry: {
    badge: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    bar: '#fb7185',
  },
  mid: {
    badge: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    bar: '#f59e0b',
  },
  offlane: {
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    bar: '#10b981',
  },
  support: {
    badge: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
    bar: '#38bdf8',
  },
  'hard support': {
    badge: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
    bar: '#a78bfa',
  },
};

function getRoleStyle(role: string) {
  return ROLE_BADGE_STYLES[role.toLowerCase()] ?? {
    badge: 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]',
    bar: 'var(--accent-primary)',
  };
}

export function formatSignedPoints(points: number): string {
  return `${points > 0 ? '+' : ''}${points.toFixed(2)}`;
}

export function getBestGameweek(gameweeks: GameweekPointsBreakdown[]): GameweekPointsBreakdown | null {
  let best: GameweekPointsBreakdown | null = null;
  for (const gameweek of gameweeks) {
    if (!best || gameweek.points > best.points) {
      best = gameweek;
    }
  }
  return best && best.points > 0 ? best : null;
}

export function getNonZeroCategories(
  categories: PlayerPointCategories,
): Array<{ key: PointCategory; label: string; value: number; accent: string }> {
  return POINT_CATEGORIES.flatMap(([key, label]) => {
    const value = categories[key];
    if (Math.abs(value) < 0.01) return [];
    return [{ key, label, value, accent: CATEGORY_ACCENTS[key] }];
  });
}

export function hasTripleCaptainContributor(gameweek: GameweekPointsBreakdown): boolean {
  return gameweek.contributors.some((contributor) => contributor.multiplier >= 3);
}

export function calculateSharePercentage(part: number, whole: number): number {
  if (whole <= 0 || part <= 0) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}

export function GameweekContributionsSection({
  gameweeks,
  totalPoints,
  currentGameweekId,
  initialExpandedPlayerKeys = [],
}: GameweekContributionsSectionProps) {
  const defaultGameweekId =
    gameweeks.find((gw) => gw.gameweekId === currentGameweekId)?.gameweekId
    ?? gameweeks[0]?.gameweekId
    ?? null;

  const [selectedGameweekId, setSelectedGameweekId] = useState<number | null>(defaultGameweekId);
  const [expandedPlayerKeys, setExpandedPlayerKeys] = useState<Set<string>>(
    () => new Set(initialExpandedPlayerKeys),
  );

  const selectedGameweek =
    gameweeks.find((gw) => gw.gameweekId === selectedGameweekId)
    ?? gameweeks.find((gw) => gw.gameweekId === defaultGameweekId)
    ?? gameweeks[0]
    ?? null;

  const bestGameweek = getBestGameweek(gameweeks);
  const maxGameweekPoints = Math.max(1, ...gameweeks.map((gw) => Math.max(0, gw.points)));

  const togglePlayerBreakdown = (key: string) => {
    setExpandedPlayerKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (gameweeks.length === 0 || !selectedGameweek) {
    return (
      <section aria-labelledby="gameweek-contributions-heading">
        <h3 id="gameweek-contributions-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Gameweek contributions
        </h3>
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)]/50 p-4 text-sm text-[var(--text-secondary)]">
          No saved gameweek lineups are available yet.
        </p>
      </section>
    );
  }

  const isSelectedCurrent = selectedGameweek.gameweekId === currentGameweekId;
  const isSelectedBest = gameweeks.length > 1 && bestGameweek?.gameweekId === selectedGameweek.gameweekId;
  const hasTripleCaptain = hasTripleCaptainContributor(selectedGameweek);
  const seasonSharePct = calculateSharePercentage(selectedGameweek.points, totalPoints);
  const nonZeroWeekCategories = getNonZeroCategories(selectedGameweek.categories);
  const positiveCategorySum = nonZeroWeekCategories.reduce(
    (sum, item) => sum + Math.max(0, item.value),
    0,
  );
  const maxContributorPoints = Math.max(
    1,
    ...selectedGameweek.contributors.map((player) => Math.max(0, player.points)),
  );

  return (
    <section aria-labelledby="gameweek-contributions-heading" className="space-y-4">
      {/* Section Header + Best GW shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3
            id="gameweek-contributions-heading"
            className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
          >
            Gameweek contributions
          </h3>
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-muted)]">
            {gameweeks.length} {gameweeks.length === 1 ? 'GW' : 'GWs'}
          </span>
        </div>

        {bestGameweek && gameweeks.length > 1 && (
          <button
            type="button"
            onClick={() => setSelectedGameweekId(bestGameweek.gameweekId)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              isSelectedBest
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:border-amber-500/40 hover:text-[var(--text-primary)]'
            }`}
          >
            <Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>
              Best: GW {bestGameweek.gameweekNumber} ·{' '}
              <span className="font-mono tabular-nums">{bestGameweek.points.toFixed(2)} pts</span>
            </span>
          </button>
        )}
      </div>

      {/* Responsive Wrapping Gameweek Selector Grid */}
      <div
        role="tablist"
        aria-label="Select a gameweek to inspect player contributions"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {gameweeks.map((gameweek) => {
          const isSelected = gameweek.gameweekId === selectedGameweek.gameweekId;
          const isCurrent = gameweek.gameweekId === currentGameweekId;
          const isBest = gameweeks.length > 1 && bestGameweek?.gameweekId === gameweek.gameweekId;
          const barPct = gameweek.points > 0
            ? Math.max(12, Math.round((gameweek.points / maxGameweekPoints) * 100))
            : 4;

          return (
            <button
              key={gameweek.gameweekId}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`gameweek-spotlight-${gameweek.gameweekId}`}
              onClick={() => setSelectedGameweekId(gameweek.gameweekId)}
              className={`group flex w-full min-w-0 cursor-pointer flex-col justify-between rounded-xl border p-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                isSelected
                  ? 'border-[var(--accent-primary)] bg-[var(--surface-raised)] shadow-sm ring-1 ring-[var(--accent-primary)]/35'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent-primary)]/50 hover:bg-[var(--surface-raised)]/70'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`truncate text-xs font-bold ${isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>
                  GW {gameweek.gameweekNumber}
                </span>
                {isCurrent ? (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-teal-500 ring-2 ring-teal-500/25"
                    title="Current gameweek"
                    aria-label="Current gameweek"
                  />
                ) : isBest ? (
                  <Trophy className="h-3 w-3 shrink-0 text-amber-500" aria-label="Highest scoring gameweek" />
                ) : null}
              </div>

              <div className="my-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${barPct}%`,
                    background: isSelected
                      ? 'var(--accent-primary)'
                      : isBest
                        ? '#f59e0b'
                        : 'color-mix(in srgb, var(--accent-primary) 55%, var(--surface-muted))',
                  }}
                />
              </div>

              <div className="flex items-baseline justify-between gap-1">
                <span
                  className={`font-mono text-sm font-bold tabular-nums leading-none ${
                    gameweek.points > 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {gameweek.points.toFixed(1)}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">pts</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Gameweek Spotlight Card */}
      <div
        id={`gameweek-spotlight-${selectedGameweek.gameweekId}`}
        role="tabpanel"
        className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)]/40"
      >
        {/* Spotlight Header */}
        <div className="border-b border-[var(--border)] bg-[var(--surface-raised)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-bold text-[var(--text-primary)]">
                  Gameweek {selectedGameweek.gameweekNumber}
                </h4>
                {isSelectedCurrent && (
                  <span className="rounded-full border border-teal-500/35 bg-teal-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                    Current
                  </span>
                )}
                {isSelectedBest && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                    Best GW
                  </span>
                )}
                {selectedGameweek.benchBoost && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/35 bg-violet-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                    <Zap className="h-2.5 w-2.5" aria-hidden="true" />
                    Bench Boost
                  </span>
                )}
                {hasTripleCaptain && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/35 bg-fuchsia-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-fuchsia-700 dark:text-fuchsia-300">
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    Triple Captain
                  </span>
                )}
              </div>

              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {selectedGameweek.contributors.length} scoring{' '}
                {selectedGameweek.contributors.length === 1 ? 'player' : 'players'}
                {totalPoints > 0 && selectedGameweek.points > 0
                  ? ` · ${seasonSharePct}% of season total`
                  : ''}
              </p>
            </div>

            <div className="shrink-0 text-right">
              <div className="font-mono text-xl font-black tabular-nums leading-none text-emerald-700 dark:text-emerald-300">
                {selectedGameweek.points.toFixed(2)}
                <span className="ml-1 font-sans text-xs font-semibold text-[var(--text-secondary)]">pts</span>
              </div>
            </div>
          </div>

          {/* Segmented Category Mix Bar for Selected Week */}
          {nonZeroWeekCategories.length > 0 && (
            <div className="mt-3.5 space-y-2 border-t border-[var(--border)]/70 pt-3">
              {positiveCategorySum > 0 && (
                <div
                  aria-hidden="true"
                  className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
                >
                  {nonZeroWeekCategories
                    .filter((item) => item.value > 0)
                    .map((item) => (
                      <div
                        key={item.key}
                        style={{
                          width: `${(item.value / positiveCategorySum) * 100}%`,
                          backgroundColor: item.accent,
                        }}
                        title={`${item.label}: ${formatSignedPoints(item.value)} pts`}
                      />
                    ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {nonZeroWeekCategories.slice(0, 5).map((item) => (
                  <span key={item.key} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.accent }} aria-hidden="true" />
                    <span>{item.label}</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatSignedPoints(item.value)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Contributor Rows with Inline Share Bars + Category Drill-Down */}
        <div className="p-3 sm:p-4">
          {selectedGameweek.contributors.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)]/60 p-4 text-center text-sm text-[var(--text-secondary)]">
              No player scoring details are available for this gameweek.
            </p>
          ) : (
            <ul className="space-y-2">
              {selectedGameweek.contributors.map((player, index) => {
                const playerKey = `${selectedGameweek.gameweekId}-${player.playerId}`;
                const isExpanded = expandedPlayerKeys.has(playerKey);
                const roleStyle = getRoleStyle(player.role);
                const shareWidthPct = player.points > 0
                  ? Math.max(4, Math.min(100, Math.round((player.points / maxContributorPoints) * 100)))
                  : 0;
                const playerShareOfWeek = calculateSharePercentage(player.points, selectedGameweek.points);
                const nonZeroPlayerCategories = getNonZeroCategories(player.categories);
                const isTopScorer = index === 0 && player.points > 0;

                return (
                  <li
                    key={playerKey}
                    className={`overflow-hidden rounded-xl border transition-colors ${
                      isExpanded
                        ? 'border-[var(--accent-primary)]/45 bg-[var(--surface)]'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border)]/80 hover:bg-[var(--surface-raised)]/60'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => togglePlayerBreakdown(playerKey)}
                      className="flex w-full cursor-pointer flex-col gap-2 px-3.5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset"
                    >
                      <div className="flex w-full items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 font-mono text-[11px] font-bold ${
                                isTopScorer
                                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                  : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                              }`}
                            >
                              #{index + 1}
                            </span>
                            <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                              {player.name}
                            </span>
                            <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${roleStyle.badge}`}>
                              {player.role}
                            </span>
                            {player.isCaptain && (
                              <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                                Captain {player.multiplier}×
                              </span>
                            )}
                            {!player.isCaptain && player.isViceCaptain && player.multiplier > 1 && (
                              <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-800 dark:text-sky-300">
                                Vice-captain {player.multiplier}×
                              </span>
                            )}
                            {player.isAutoSub && (
                              <span className="rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-800 dark:text-cyan-300">
                                Auto-sub
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <div className="text-right">
                            <div className="font-mono text-sm font-bold tabular-nums leading-tight text-emerald-700 dark:text-emerald-300">
                              {player.points.toFixed(2)} pts
                            </div>
                            {player.multiplier > 1 ? (
                              <div className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                                {player.basePoints.toFixed(2)} × {player.multiplier}
                              </div>
                            ) : selectedGameweek.points > 0 ? (
                              <div className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                                {playerShareOfWeek}% of week
                              </div>
                            ) : null}
                          </div>
                          <ChevronDown
                            aria-hidden="true"
                            className={`h-4 w-4 text-[var(--text-muted)] transition-transform duration-200 ${
                              isExpanded ? 'rotate-180 text-[var(--text-primary)]' : ''
                            }`}
                          />
                        </div>
                      </div>

                      {/* Share Bar */}
                      <div aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${shareWidthPct}%`,
                            backgroundColor: roleStyle.bar,
                          }}
                        />
                      </div>
                    </button>

                    {/* Expandable Category Drill-Down */}
                    {isExpanded && (
                      <div className="border-t border-[var(--border)]/80 bg-[var(--surface-raised)]/65 px-3.5 py-2.5">
                        {player.multiplier > 1 && (
                          <p className="mb-2 text-[11px] text-[var(--text-secondary)]">
                            Multiplier applied:{' '}
                            <span className="font-mono font-semibold text-[var(--text-primary)]">
                              {player.basePoints.toFixed(2)} base × {player.multiplier} = {player.points.toFixed(2)} pts
                            </span>
                            {' '}(category chips below reflect multiplied points)
                          </p>
                        )}
                        {nonZeroPlayerCategories.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {nonZeroPlayerCategories.map((category) => (
                              <span
                                key={category.key}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
                              >
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: category.accent }}
                                  aria-hidden="true"
                                />
                                <span className="text-[var(--text-secondary)]">{category.label}</span>
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    category.value < 0
                                      ? 'text-rose-700 dark:text-rose-300'
                                      : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {formatSignedPoints(category.value)}
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-[var(--text-muted)]">
                            No itemized category breakdown recorded for this player.
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

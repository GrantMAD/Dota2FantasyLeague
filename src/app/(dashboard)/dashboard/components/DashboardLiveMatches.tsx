'use client';

import Link from 'next/link';
import { Radio, ArrowRight, Shield, Swords, Calendar, Users } from 'lucide-react';
import { TeamLogo } from '@/app/(dashboard)/matches/components/TeamLogo';
import type { MatchData } from '@/app/(dashboard)/matches/components/MatchCard';

interface DashboardLiveMatchesProps {
  matches: MatchData[];
  loading?: boolean;
  userSquadTeamIds?: number[];
  userBenchTeamIds?: number[];
}

export function DashboardLiveMatches({
  matches,
  loading = false,
  userSquadTeamIds = [],
  userBenchTeamIds = [],
}: DashboardLiveMatchesProps) {
  if (loading) {
    return (
      <section aria-labelledby="live-matches-heading" className="mb-8">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400">
              <Radio className="h-4 w-4 animate-pulse" />
            </div>
            <h3 id="live-matches-heading" className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Matches In Progress
            </h3>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border p-4"
              style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}
            />
          ))}
        </div>
      </section>
    );
  }

  if (!matches || matches.length === 0) {
    return null;
  }

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return null;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const formatTeamName = (name: string | undefined | null, fallback: string) => {
    if (!name) return fallback;
    if (/^\d+$/.test(name.trim())) {
      return `Team ${name.trim()}`;
    }
    return name;
  };

  return (
    <section aria-labelledby="live-matches-heading" className="mb-8">
      <div className="mb-4 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 sm:items-center">
          <div className="relative flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/15 text-rose-600 dark:text-rose-400">
            <Radio className="h-4 w-4 animate-pulse" />
            <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <h3 id="live-matches-heading" className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Live Matches
              </h3>
              <span className="shrink-0 rounded-full border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                {matches.length} {matches.length === 1 ? 'Game' : 'Games'} Live
              </span>
            </div>
            <p className="mt-0.5 text-xs sm:mt-0" style={{ color: 'var(--text-muted)' }}>
              Esports fixtures currently in progress
            </p>
          </div>
        </div>

        <Link
          href="/matches?status=live"
          className="inline-flex self-end items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--surface-muted)] hover:opacity-80 sm:self-auto sm:rounded-none sm:px-0 sm:py-0 sm:hover:bg-transparent"
          style={{ color: 'var(--accent-primary)' }}
        >
          View All Matches
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {matches.map((match) => {
          const radiantName = formatTeamName(match.radiant_team?.name, 'Radiant');
          const direName = formatTeamName(match.dire_team?.name, 'Dire');
          const radiantTag = match.radiant_team?.tag || radiantName.slice(0, 3).toUpperCase();
          const direTag = match.dire_team?.tag || direName.slice(0, 3).toUpperCase();
          const durationText = formatDuration(match.duration_seconds);

          const hasStarterImpact = userSquadTeamIds.includes(match.radiant_team_id) || userSquadTeamIds.includes(match.dire_team_id);
          const hasBenchImpact = userBenchTeamIds.includes(match.radiant_team_id) || userBenchTeamIds.includes(match.dire_team_id);
          const hasFantasyImpact = hasStarterImpact || hasBenchImpact;

          const cardBorderClass = hasStarterImpact
            ? 'border-emerald-500/40 hover:border-emerald-500/70'
            : hasBenchImpact
              ? 'border-sky-500/40 hover:border-sky-500/70'
              : 'hover:border-rose-500/50';

          return (
            <Link
              key={match.id}
              href={`/matches/${match.id}`}
              className={`group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${cardBorderClass}`}
              style={{
                background: 'var(--surface-raised)',
                borderColor: hasFantasyImpact ? undefined : 'var(--border)',
              }}
            >
              {/* Slim top broadcast hairline */}
              <div aria-hidden="true" className="h-0.5 w-full bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500" />

              <div className="flex flex-1 flex-col gap-3 p-3.5">
                {/* Compact tournament header */}
                <div className="flex min-w-0 items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <Swords className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    <p
                      className="min-w-0 flex-1 whitespace-normal break-words text-xs font-semibold leading-snug"
                      style={{ color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}
                    >
                      {match.tournaments?.name || 'Tournament'}
                    </p>
                  </div>
                  <span className="shrink-0 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-mono font-medium" style={{ color: 'var(--text-muted)' }}>
                    {match.best_of ? `Bo${match.best_of}` : 'Match'}
                  </span>
                </div>

                {/* Horizontal broadcast scoreboard */}
                <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <TeamLogo
                      name={radiantName}
                      logoUrl={match.radiant_team?.logo_url}
                      tag={radiantTag}
                      size="sm"
                      faction="radiant"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className="whitespace-normal break-words text-xs font-bold leading-snug transition-colors group-hover:text-cyan-600 dark:group-hover:text-cyan-300 sm:text-sm"
                        style={{ color: 'var(--text-primary)', overflowWrap: 'anywhere' }}
                      >
                        {radiantName}
                      </p>
                      <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                        Radiant
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-center justify-center gap-0.5 px-1">
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-700 dark:text-rose-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                      {durationText ? durationText : 'LIVE'}
                    </span>
                    <span className="text-[9px] font-black tracking-widest text-[var(--text-muted)]">
                      VS
                    </span>
                  </div>

                  <div className="flex min-w-0 items-center justify-end gap-2 text-right">
                    <div className="min-w-0 flex-1">
                      <p
                        className="whitespace-normal break-words text-xs font-bold leading-snug transition-colors group-hover:text-cyan-600 dark:group-hover:text-cyan-300 sm:text-sm"
                        style={{ color: 'var(--text-primary)', overflowWrap: 'anywhere' }}
                      >
                        {direName}
                      </p>
                      <span className="text-[10px] font-mono text-rose-700 dark:text-rose-400">
                        Dire
                      </span>
                    </div>
                    <TeamLogo
                      name={direName}
                      logoUrl={match.dire_team?.logo_url}
                      tag={direTag}
                      size="sm"
                      faction="dire"
                    />
                  </div>
                </div>

                {/* Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs" style={{ borderColor: 'var(--border)' }}>
                  {hasFantasyImpact ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hasStarterImpact ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <Shield className="h-3 w-3" />
                          Fantasy Starters Playing
                        </span>
                      ) : null}
                      {hasBenchImpact ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                          <Users className="h-3 w-3" />
                          {hasStarterImpact ? '+ Bench Players' : 'Bench Players Playing'}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <span className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <Calendar className="h-3 w-3" />
                      Live Box Score
                    </span>
                  )}
                  <span className="flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold transition-transform group-hover:translate-x-0.5" style={{ color: 'var(--accent-primary)' }}>
                    Match Details &rarr;
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

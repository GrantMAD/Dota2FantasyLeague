'use client';

import { FixtureDifficultyBadge } from '@/components/FixtureDifficultyBadge';
import type { FixtureDifficultyResult } from '@/lib/fixture-difficulty';
import type { FantasyPlayer as LineupPlayer } from '@/types/fantasy';

export interface LineupFixture {
  id: number;
  scheduled_time: string;
  team_a_id: number | null;
  team_b_id: number | null;
  radiant_team?: { name: string } | null;
  dire_team?: { name: string } | null;
  tournaments?: { name: string } | null;
}

export function formatFixtureDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface LineupFixtureDetailsProps {
  player: LineupPlayer;
  fixturesByTeam: Map<number, LineupFixture[]>;
  difficultyByTeam: Map<number, FixtureDifficultyResult>;
  loading: boolean;
}

export function LineupFixtureDetails({
  player,
  fixturesByTeam,
  difficultyByTeam,
  loading,
}: LineupFixtureDetailsProps) {
  const teamId = player.professional_teams?.id ?? player.team_id ?? null;
  if (teamId === null) {
    return <p className="mt-3 text-xs text-[var(--text-muted)]">No team schedule available.</p>;
  }
  if (loading) {
    return <p role="status" className="mt-3 text-xs text-[var(--text-muted)]">Loading selected-gameweek fixtures…</p>;
  }

  const fixtures = fixturesByTeam.get(teamId) ?? [];
  if (fixtures.length === 0) {
    return <p className="mt-3 text-xs text-[var(--text-muted)]">No scheduled fixture for this team in this gameweek.</p>;
  }

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Selected gameweek fixtures</p>
      {fixtures.map((fixture) => {
        const isTeamA = fixture.team_a_id === teamId;
        const opponentId = isTeamA ? fixture.team_b_id : fixture.team_a_id;
        const opponentName = isTeamA
          ? fixture.dire_team?.name || 'Opponent TBA'
          : fixture.radiant_team?.name || 'Opponent TBA';
        return (
          <div key={fixture.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="truncate font-medium text-[var(--text-primary)]">vs {opponentName}</p>
              <p className="mt-0.5 text-[var(--text-muted)]">
                {formatFixtureDate(fixture.scheduled_time)}
                {fixture.tournaments?.name ? ` · ${fixture.tournaments.name}` : ''}
              </p>
            </div>
            <FixtureDifficultyBadge
              difficulty={opponentId === null ? undefined : difficultyByTeam.get(opponentId)}
            />
          </div>
        );
      })}
    </div>
  );
}

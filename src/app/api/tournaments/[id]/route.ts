import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { withApiTelemetry } from '@/lib/api-telemetry';


interface RouteContext {
  params: Promise<{ id: string }>;
}

interface TournamentRecord {
  [column: string]: unknown;
  id: number;
  name: string;
  tier: string | null;
}

interface SeriesRecord {
  id: number;
  series_number: number | null;
  best_of: number | null;
  gameweek_id: number | null;
  team_a_id: number | null;
  team_b_id: number | null;
}

interface MatchRecord {
  [column: string]: unknown;
  id: number;
  series_id: number;
  gameweek_id: number | null;
  team_a_id: number | null;
  team_b_id: number | null;
  match_number: number | null;
  status: string;
  scheduled_time: string;
  duration_minutes: number | null;
  winner_team_id: number | null;
}

interface TeamRecord {
  id: number;
  name: string;
  slug: string;
  region: string | null;
  logo_url: string | null;
}

const PLAYER_STATS_PAGE_SIZE = 1000;

/**
 * GET /api/tournaments/[id]
 * Returns a single tournament with its series, matches, and competing teams.
 */
async function getHandler(request: NextRequest, context: RouteContext) {
  try {
    const params = await context.params;
    const tournamentId = parseInt(params.id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid tournament ID.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();

    // 1. Fetch tournament
    const { data: tournamentData, error: tError } = await supabase
      .from('tournaments')
      .select('*')
      .eq('id', tournamentId)
      .maybeSingle();
    const tournament = tournamentData as TournamentRecord | null;

    if (tError) {
      return NextResponse.json(
        { error: 'Failed to fetch tournament.', details: tError.message },
        { status: 500 }
      );
    }

    if (!tournament) {
      return NextResponse.json({ error: 'Tournament not found.' }, { status: 404 });
    }

    // 2. Fetch series belonging to this tournament
    const { data: seriesData, error: sError } = await supabase
      .from('tournament_series')
      .select('id, series_number, best_of, gameweek_id, team_a_id, team_b_id')
      .eq('tournament_id', tournamentId)
      .order('series_number', { ascending: true });
    const seriesList = (seriesData ?? []) as SeriesRecord[];

    if (sError) {
      return NextResponse.json(
        { error: 'Failed to fetch series.', details: sError.message },
        { status: 500 }
      );
    }

    const seriesIds = seriesList.map((series) => series.id);
    const seriesMap = new Map(seriesList.map((series) => [series.id, series] as const));

    // 3. Fetch matches belonging to those series
    let matches: MatchRecord[] = [];
    if (seriesIds.length > 0) {
      const { data: matchData, error: mError } = await supabase
        .from('matches')
        .select(`
          id,
          series_id,
          gameweek_id,
          team_a_id,
          team_b_id,
          match_number,
          status,
          scheduled_time,
          duration_minutes,
          winner_team_id
        `)
        .in('series_id', seriesIds)
        .order('scheduled_time', { ascending: true });

      if (mError) {
        return NextResponse.json(
          { error: 'Failed to fetch tournament matches.', details: mError.message },
          { status: 500 }
        );
      }
      matches = (matchData ?? []) as MatchRecord[];
    }

    // 4. Resolve teams, logos, and completed-match player stats presence in parallel
    const teamIds = [
      ...new Set([
        ...seriesList.flatMap((series) => [series.team_a_id, series.team_b_id]),
        ...matches.flatMap((match) => [match.team_a_id, match.team_b_id]),
      ]),
    ].filter((id): id is number => id !== null);
    const completedMatchIds = matches
      .filter((match) => match.status === 'completed')
      .map((match) => match.id);

    const [teamResult, statsResult] = await Promise.all([
      teamIds.length > 0
        ? supabase
            .from('professional_teams')
            .select('id, name, slug, region, logo_url')
            .in('id', teamIds)
        : Promise.resolve({ data: [] as TeamRecord[] }),
      (async () => {
        const allStats: Array<{ match_id: number; player_id: number }> = [];
        for (let offset = 0; completedMatchIds.length > 0; offset += PLAYER_STATS_PAGE_SIZE) {
          const { data, error } = await supabase
            .from('match_player_stats')
            .select('match_id, player_id')
            .in('match_id', completedMatchIds)
            .order('match_id', { ascending: true })
            .order('player_id', { ascending: true })
            .range(offset, offset + PLAYER_STATS_PAGE_SIZE - 1);
          if (error) {
            return { data: null, error };
          }

          const page = (data ?? []) as Array<{ match_id: number; player_id: number }>;
          allStats.push(...page);
          if (page.length < PLAYER_STATS_PAGE_SIZE) break;
        }
        return { data: allStats, error: null };
      })(),
    ]);

    if (statsResult.error) {
      return NextResponse.json(
        { error: 'Failed to fetch tournament player stats.', details: statsResult.error.message },
        { status: 500 }
      );
    }

    const teams = (teamResult.data ?? []) as TeamRecord[];
    const playerIdsByMatch = new Map<number, number[]>();
    for (const row of (statsResult.data ?? []) as Array<{ match_id: number; player_id: number }>) {
      const existing = playerIdsByMatch.get(row.match_id);
      if (existing) {
        if (!existing.includes(row.player_id)) existing.push(row.player_id);
      } else {
        playerIdsByMatch.set(row.match_id, [row.player_id]);
      }
    }
    const teamById = new Map(teams.map((team) => [team.id, team] as const));

    // 5. Enrich matches with team objects, best_of, duration_seconds, and player_ids
    const enrichedMatches = matches.map((match) => {
      const sInfo = seriesMap.get(match.series_id);
      const teamA = match.team_a_id === null ? undefined : teamById.get(match.team_a_id);
      const teamB = match.team_b_id === null ? undefined : teamById.get(match.team_b_id);
      const playerIds = playerIdsByMatch.get(match.id) ?? [];

      return {
        ...match,
        match_number: match.match_number || 1,
        best_of: sInfo?.best_of || 3,
        series_number: sInfo?.series_number || 1,
        scheduled_at: match.scheduled_time,
        duration_seconds: match.duration_minutes ? match.duration_minutes * 60 : null,
        player_ids: playerIds,
        has_player_stats: playerIds.length > 0,
        radiant_team_id: match.team_a_id,
        dire_team_id: match.team_b_id,
        radiant_team: teamA ? { ...teamA, tag: teamA.name.slice(0, 4).toUpperCase() } : null,
        dire_team: teamB ? { ...teamB, tag: teamB.name.slice(0, 4).toUpperCase() } : null,
        tournaments: { id: tournament.id, name: tournament.name, tier: tournament.tier },
      };
    });

    return NextResponse.json({
      tournament,
      teams,
      series: seriesList ?? [],
      matches: enrichedMatches,
    });
  } catch {
    return NextResponse.json({ error: 'An unexpected error occurred.' }, { status: 500 });
  }
}

export const GET = withApiTelemetry('GET', '/api/tournaments/:id', getHandler);

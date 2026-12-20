import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { withApiTelemetry } from '@/lib/api-telemetry';
import { SEASON_RECAP_CARD_THEMES } from '@/lib/season-recap';
import { renderSeasonRecapPng } from '@/lib/season-recap-png';
import {
  buildGameweekPointsBreakdown,
  type PlayerPointCategories,
  type PointsLineup,
  type PointsPerformance,
  type PointsPlayer,
} from '@/lib/dashboard-points';

export const runtime = 'nodejs';

type FantasySeasonRow = {
  id: number;
  season_id: number;
  total_points: number | null;
  global_rank: number | null;
  triple_captain_gameweek_id: number | null;
  bench_boost_gameweek_id: number | null;
};

type SeasonRow = {
  id: number;
  name: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
};

type GameweekRow = {
  id: number;
  season_id: number;
  gameweek_number: number;
  status: string;
};

type LineupRow = PointsLineup & {
  fantasy_season_id: number;
};

type StandingRow = {
  fantasy_season_id: number;
  gameweek_id: number;
  rank: number;
  league_id: number | null;
};

type PerformanceRow = {
  gameweek_id: number;
  player_id: number;
  fantasy_points_breakdown:
    | { total_points: number | null }
    | Array<{ total_points: number | null }>
    | null;
};

function toTotalCategories(totalPoints: number): PlayerPointCategories {
  return {
    combat: totalPoints,
    economy: 0,
    objective: 0,
    teamfight: 0,
    win: 0,
    series: 0,
    performance: 0,
    consistency: 0,
    penalty: 0,
  };
}

type LeagueStandingRow = {
  fantasy_season_id: number;
  rank: number | null;
};

type TransferAuditRow = {
  record_id: number | string | null;
  new_values: {
    transfers_in?: unknown;
    transfers_out?: unknown;
  } | null;
};

function errorResponse(message: string, status = 500) {
  return NextResponse.json({ error: message }, { status });
}

function countTransferMoves(value: unknown): number {
  return Array.isArray(value)
    ? value.filter((playerId) => Number.isInteger(playerId) && Number(playerId) > 0).length
    : 0;
}

async function getHandler(request: NextRequest) {
  try {
    const { userId } = await verifyAuth(request);
    const supabase = getSupabaseServerClient();
    const pngRequested = request.nextUrl.searchParams.get('format') === 'png';
    const fantasySeasonId = Number(request.nextUrl.searchParams.get('fantasySeasonId'));
    const requestedTheme = request.nextUrl.searchParams.get('theme');
    if (pngRequested && (!Number.isInteger(fantasySeasonId) || fantasySeasonId < 1)) {
      return errorResponse('A valid fantasy season ID is required for PNG export.', 400);
    }
    if (pngRequested && !SEASON_RECAP_CARD_THEMES.some((theme) => theme.id === requestedTheme)) {
      return errorResponse('A valid recap card theme is required for PNG export.', 400);
    }

    // These tables are not represented in the generated Supabase table types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const { data: fantasySeasonData, error: fantasySeasonError } = await db
      .from('fantasy_seasons')
      .select('id, season_id, total_points, global_rank, triple_captain_gameweek_id, bench_boost_gameweek_id')
      .eq('user_id', userId);
    if (fantasySeasonError) {
      throw new Error(`Failed to fetch your season records: ${fantasySeasonError.message}`);
    }

    const fantasySeasons = (fantasySeasonData ?? []) as FantasySeasonRow[];
    if (fantasySeasons.length === 0) {
      return pngRequested
        ? errorResponse('The requested season recap was not found.', 404)
        : NextResponse.json({ recaps: [] }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const fantasySeasonIds = fantasySeasons.map((season) => season.id);
    const seasonIds = [...new Set(fantasySeasons.map((season) => season.season_id))];

    const [
      seasonsResult,
      gameweeksResult,
      lineupsResult,
      standingsResult,
      leagueStandingsResult,
    ] = await Promise.all([
      db.from('seasons')
        .select('id, name, status, start_date, end_date')
        .in('id', seasonIds),
      db.from('gameweeks')
        .select('id, season_id, gameweek_number, status')
        .in('season_id', seasonIds)
        .order('gameweek_number', { ascending: true }),
      db.from('fantasy_lineups')
        .select('id, fantasy_season_id, gameweek_id, total_points, carry_id, mid_id, offlane_id, support_id, hard_support_id, bench_1_id, bench_2_id, bench_3_id, captain_player_id, vice_captain_player_id')
        .in('fantasy_season_id', fantasySeasonIds),
      db.from('season_standings')
        .select('fantasy_season_id, gameweek_id, rank, league_id')
        .in('fantasy_season_id', fantasySeasonIds)
        .is('league_id', null),
      db.from('league_participants')
        .select('fantasy_season_id, rank')
        .in('fantasy_season_id', fantasySeasonIds)
        .not('rank', 'is', null)
        .order('rank', { ascending: true })
        .limit(100),
    ]);

    for (const [label, result] of [
      ['seasons', seasonsResult],
      ['gameweeks', gameweeksResult],
      ['lineups', lineupsResult],
      ['standings', standingsResult],
      ['league standings', leagueStandingsResult],
    ] as const) {
      if (result.error) throw new Error(`Failed to fetch season ${label}: ${result.error.message}`);
    }

    const seasons = (seasonsResult.data ?? []) as SeasonRow[];
    const gameweeks = (gameweeksResult.data ?? []) as GameweekRow[];
    const lineups = (lineupsResult.data ?? []) as LineupRow[];
    const standings = (standingsResult.data ?? []) as StandingRow[];
    const leagueStandings = (leagueStandingsResult.data ?? []) as LeagueStandingRow[];
    const gameweekById = new Map(gameweeks.map((gameweek) => [gameweek.id, gameweek]));
    const finishedSeasonIds = new Set(
      seasons.filter((season) => {
        const seasonGameweeks = gameweeks.filter((gameweek) => gameweek.season_id === season.id);
        const allGameweeksClosed = seasonGameweeks.length > 0
          && seasonGameweeks.every((gameweek) => gameweek.status === 'closed' || gameweek.status === 'locked');
        return season.status === 'ended' || season.status === 'archived' || allGameweeksClosed;
      }).map((season) => season.id),
    );
    const finishedFantasySeasons = fantasySeasons.filter((fantasySeason) =>
      finishedSeasonIds.has(fantasySeason.season_id));
    if (finishedFantasySeasons.length === 0) {
      return pngRequested
        ? errorResponse('The requested season recap was not found.', 404)
        : NextResponse.json({ recaps: [] }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const finishedFantasySeasonIds = finishedFantasySeasons.map((season) => season.id);
    const finishedGameweekIds = gameweeks
      .filter((gameweek) => finishedSeasonIds.has(gameweek.season_id))
      .map((gameweek) => gameweek.id);

    const transferAuditRows: TransferAuditRow[] = [];
    const transferPageSize = 1000;
    for (let offset = 0; ; offset += transferPageSize) {
      const { data, error } = await db.from('audit_log')
        .select('record_id, new_values')
        .eq('changed_by', userId)
        .eq('action', 'TRANSFER')
        .eq('table_name', 'squad_players')
        .in('record_id', finishedFantasySeasonIds)
        .order('created_at', { ascending: true })
        .range(offset, offset + transferPageSize - 1);
      if (error) throw new Error(`Failed to fetch season transfer history: ${error.message}`);
      const page = (data ?? []) as TransferAuditRow[];
      transferAuditRows.push(...page);
      if (page.length < transferPageSize) break;
    }

    const finishedGameweekIdSet = new Set(finishedGameweekIds);
    const finishedLineups = lineups.filter(
      (lineup) => finishedFantasySeasonIds.includes(lineup.fantasy_season_id)
        && finishedGameweekIdSet.has(lineup.gameweek_id),
    );
    const playerIds = [...new Set(finishedLineups.flatMap((lineup) => [
      lineup.carry_id,
      lineup.mid_id,
      lineup.offlane_id,
      lineup.support_id,
      lineup.hard_support_id,
      lineup.bench_1_id,
      lineup.bench_2_id,
      lineup.bench_3_id,
    ].filter((playerId): playerId is number => playerId !== null)))];

    const performanceRows: PerformanceRow[] = [];
    if (finishedGameweekIds.length > 0 && playerIds.length > 0) {
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await db.from('player_performances')
          .select('gameweek_id, player_id, fantasy_points_breakdown(total_points)')
          .in('gameweek_id', finishedGameweekIds)
          .in('player_id', playerIds)
          .order('gameweek_id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) throw new Error(`Failed to fetch season player scores: ${error.message}`);
        const page = (data ?? []) as PerformanceRow[];
        performanceRows.push(...page);
        if (page.length < pageSize) break;
      }
    }

    const performances: PointsPerformance[] = performanceRows.map((row) => {
      const breakdown = Array.isArray(row.fantasy_points_breakdown)
        ? row.fantasy_points_breakdown[0] ?? null
        : row.fantasy_points_breakdown;
      return {
        gameweek_id: row.gameweek_id,
        player_id: row.player_id,
        categories: toTotalCategories(Number(breakdown?.total_points ?? 0)),
      };
    });

    const playersResult = playerIds.length
      ? await db.from('professional_players').select('id, name, in_game_name, primary_role').in('id', playerIds)
      : { data: [], error: null };
    if (playersResult.error) {
      throw new Error(`Failed to fetch top-scoring players: ${playersResult.error.message}`);
    }
    const players = (playersResult.data ?? []) as PointsPlayer[];
    const gameweekNumbers = new Map(gameweeks.map((gameweek) => [gameweek.id, gameweek.gameweek_number]));

    const transferCounts = new Map<number, number>();
    for (const transfer of transferAuditRows) {
      const fantasySeasonId = Number(transfer.record_id);
      if (!finishedFantasySeasonIds.includes(fantasySeasonId)) continue;
      const moves = Math.max(
        countTransferMoves(transfer.new_values?.transfers_in),
        countTransferMoves(transfer.new_values?.transfers_out),
      );
      transferCounts.set(fantasySeasonId, (transferCounts.get(fantasySeasonId) ?? 0) + moves);
    }

    const recaps = finishedFantasySeasons.map((fantasySeason) => {
      const season = seasons.find((item) => item.id === fantasySeason.season_id);
      const seasonGameweeks = gameweeks
        .filter((gameweek) => gameweek.season_id === fantasySeason.season_id)
        .sort((a, b) => a.gameweek_number - b.gameweek_number);
      const closedGameweekIds = new Set(seasonGameweeks
        .filter((gameweek) => gameweek.status === 'closed' || gameweek.status === 'locked')
        .map((gameweek) => gameweek.id));
      const userLineups = lineups
        .filter((lineup) => lineup.fantasy_season_id === fantasySeason.id && closedGameweekIds.has(lineup.gameweek_id))
        .map((lineup) => ({
          gameweek: gameweekById.get(lineup.gameweek_id)?.gameweek_number ?? 0,
          points: Number(lineup.total_points ?? 0),
        }))
        .sort((a, b) => a.gameweek - b.gameweek);
      const userStandings = standings
        .filter((standing) => standing.fantasy_season_id === fantasySeason.id
          && standing.league_id == null
          && closedGameweekIds.has(standing.gameweek_id))
        .map((standing) => ({
          gameweek: gameweekById.get(standing.gameweek_id)?.gameweek_number ?? 0,
          rank: standing.rank,
        }))
        .sort((a, b) => a.gameweek - b.gameweek);
      const closedLineups = lineups.filter(
        (lineup) => lineup.fantasy_season_id === fantasySeason.id && closedGameweekIds.has(lineup.gameweek_id),
      );
      const breakdowns = buildGameweekPointsBreakdown({
        lineups: closedLineups,
        performances,
        players,
        gameweekNumbers,
        tripleCaptainGameweekId: fantasySeason.triple_captain_gameweek_id ?? null,
        benchBoostGameweekId: fantasySeason.bench_boost_gameweek_id ?? null,
      });
      const pointsByPlayer = new Map<number, { name: string; points: number }>();
      for (const breakdown of breakdowns) {
        for (const contributor of breakdown.contributors) {
          const existing = pointsByPlayer.get(contributor.playerId);
          pointsByPlayer.set(contributor.playerId, {
            name: contributor.name,
            points: (existing?.points ?? 0) + contributor.points,
          });
        }
      }
      const topScorer = [...pointsByPlayer.values()]
        .filter((entry) => entry.points > 0)
        .sort((a, b) => b.points - a.points)[0] ?? null;
      const bestGameweek = [...userLineups].sort((a, b) => b.points - a.points)[0] ?? null;
      const userLeagueRanks = leagueStandings
        .filter((standing) => standing.fantasy_season_id === fantasySeason.id)
        .map((standing) => standing.rank)
        .filter((rank): rank is number => rank != null && rank > 0);
      const bestLeagueRank = userLeagueRanks.length ? Math.min(...userLeagueRanks) : null;

      return {
        seasonId: fantasySeason.season_id,
        fantasySeasonId: fantasySeason.id,
        seasonName: season?.name ?? 'Fantasy season',
        startDate: season?.start_date ?? null,
        endDate: season?.end_date ?? null,
        totalPoints: Number(fantasySeason.total_points ?? 0),
        finalGlobalRank: fantasySeason.global_rank,
        bestGameweek,
        rankProgression: userStandings.length > 1
          ? {
              startingRank: userStandings[0].rank,
              finalRank: userStandings[userStandings.length - 1].rank,
            }
          : null,
        topPlayer: topScorer
          ? {
              name: topScorer.name,
              points: Number(topScorer.points.toFixed(1)),
            }
          : null,
        transferCount: transferCounts.get(fantasySeason.id) ?? 0,
        bestLeagueRank,
      };
    }).sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''));

    if (pngRequested) {
      const { data: userData, error: consentError } = await db.from('users')
        .select('season_recap_sharing_consent')
        .eq('id', userId)
        .maybeSingle();
      if (consentError) throw new Error(`Failed to verify recap sharing consent: ${consentError.message}`);
      if (userData?.season_recap_sharing_consent !== true) {
        return errorResponse('Enable recap sharing in your account before exporting a PNG.', 403);
      }

      const recap = recaps.find((item) => item.fantasySeasonId === fantasySeasonId);
      if (!recap) return errorResponse('The requested season recap was not found.', 404);

      const theme = SEASON_RECAP_CARD_THEMES.find((item) => item.id === requestedTheme);
      if (!theme) return errorResponse('A valid recap card theme is required for PNG export.', 400);
      const png = await renderSeasonRecapPng(recap, theme.id);
      const pngBody = new Uint8Array(png.byteLength);
      pngBody.set(png);
      const response = new NextResponse(pngBody, {
        headers: {
          'Content-Type': 'image/png',
          'Content-Disposition': 'attachment; filename="dota-fantasy-season-recap.png"',
          'Cache-Control': 'private, no-store',
        },
      });
      return response;
    }

    return NextResponse.json({ recaps }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error: unknown) {
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: number }).status)
      : 500;
    const message = error instanceof Error ? error.message : 'Unable to load season recap.';
    return errorResponse(message, Number.isInteger(status) ? status : 500);
  }
}

export const GET = withApiTelemetry('GET', '/api/season-recap', getHandler);

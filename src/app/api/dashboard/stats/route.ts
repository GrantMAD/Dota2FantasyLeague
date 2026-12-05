import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { verifyAuth, applyRefreshedTokens, isAuthError } from '@/lib/auth-utils';
import { getOrCreateFantasySeason } from '@/lib/fantasy-season';
import { aggregatePlayerGameweekBreakdowns } from '@/lib/player-gameweek-breakdown';
import { getEquivalentProviderIds, getRelatedPlayerIds } from '@/lib/jobs/player-identity';
import { selectDashboardGameweek } from '@/lib/dashboard/gameweek-selection';
import { getBenchAndReserveIds, resolveBenchTeamIds } from '@/lib/dashboard/bench-teams';
import { withApiTelemetry } from '@/lib/api-telemetry';
import { fetchLeagueRankMovements } from '@/lib/dashboard-league-rank-movements';
import { fetchDashboardStatTrends } from '@/lib/dashboard-stat-trends';
import { fetchHasCompleteSeasonLineup } from '@/lib/dashboard-onboarding';

const PRIVATE_CACHE_HEADERS = { 'Cache-Control': 'private, no-store' };

async function getHandler(request: NextRequest) {
  try {
    const user = await verifyAuth(request);

    const supabase = getSupabaseServerClient();

    // Phase 1: Parallel initial queries (fantasy_season, gameweeks, user leagues)
    const [fantasySeason, gameweeksRes, previousClosedGameweekRes, leaguesRes, profileRes] = await Promise.all([
      getOrCreateFantasySeason(supabase, user.userId),
      // Fetch the active and next upcoming gameweeks; the dashboard always shows
      // the active game's saved lineup, even after its deadline has passed.
      supabase
        .from('gameweeks')
        .select('id, gameweek_number, deadline, status')
        .in('status', ['upcoming', 'active'])
        .order('start_date', { ascending: true })
        .limit(2),
      supabase
        .from('gameweeks')
        .select('id, gameweek_number, deadline, status')
        .eq('status', 'closed')
        .order('id', { ascending: false })
        .limit(1),
      supabase
        .from('league_participants')
        .select(`
          rank,
          points,
          leagues(id, name)
        `)
        .eq('user_id', user.userId)
        .limit(3),
      supabase
        .from('users')
        .select('display_name, username')
        .eq('id', user.userId)
        .maybeSingle(),
    ]);

    if (previousClosedGameweekRes.error) {
      console.warn('Unable to fetch the latest closed gameweek:', previousClosedGameweekRes.error.message);
    }

    const previousClosedGameweek = previousClosedGameweekRes.data?.[0] ?? null;
    const gameweek = selectDashboardGameweek(
      gameweeksRes.data ?? [],
      previousClosedGameweek,
    );
    if (profileRes.error) {
      throw new Error(`Failed to fetch manager profile: ${profileRes.error.message}`);
    }
    const displayName = profileRes.data?.display_name?.trim() || profileRes.data?.username || null;

    const leagueRows = leaguesRes.data || [];
    const leagueIds = leagueRows
      .map((l) => {
        const league = Array.isArray(l.leagues) ? l.leagues[0] : l.leagues;
        return league?.id;
      })
      .filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0);
    const [leagueRankMovements, dashboardStatTrends] = fantasySeason?.id
      ? await Promise.all([
          fetchLeagueRankMovements(supabase, user.userId, fantasySeason.id, leagueIds),
          fetchDashboardStatTrends(supabase, fantasySeason.id, fantasySeason.season_id),
        ])
      : [
          new Map<number, number>(),
          {
            gameweekPointsDelta: null,
            gameweekRankMovement: null,
            status: 'insufficient-history' as const,
          },
        ];
    const leagues = leagueRows.map((l) => {
      const league = Array.isArray(l.leagues)
        ? l.leagues[0] ?? null
        : l.leagues as { id?: number; name?: string } | null;
      return {
        rank: l.rank ?? null,
        points: l.points ?? undefined,
        rankMovement: league?.id ? leagueRankMovements.get(league.id) ?? null : null,
        leagues: league,
      };
    });

    if (!fantasySeason || !fantasySeason.id) {
      const emptyData = {
        fantasySeasonId: null,
        displayName,
        gameweek,
        totalPoints: 0,
        globalRank: null,
        gameweekPointsDelta: dashboardStatTrends.gameweekPointsDelta,
        gameweekRankMovement: dashboardStatTrends.gameweekRankMovement,
        dashboardTrendStatus: dashboardStatTrends.status,
        targetPoints: null,
        targetRank: null,
        bankBalance: 45,
        squadValue: 0,
        freeTransfers: 2,
        activeSquadCount: 0,
        ownedPlayerCount: 0,
        captain: null,
        viceCaptain: null,
        hasCompleteLineup: false,
        leagueStandings: leagues,
      };
      const emptyResponse = NextResponse.json(emptyData, { headers: PRIVATE_CACHE_HEADERS });
      applyRefreshedTokens(emptyResponse, user);
      return emptyResponse;
    }

    const freeTransfers = fantasySeason.free_transfers ?? 2;

    // Phase 2: Parallel squad info and lineup query
    const [squadRes, squadCountRes, lineupRes, hasCompleteSeasonLineup] = await Promise.all([
      supabase
        .from('fantasy_squads')
        .select('id, name, fantasy_squad_members(player_id, removed_date)')
        .eq('fantasy_season_id', fantasySeason.id)
        .maybeSingle(),
      supabase
        .from('fantasy_squads')
        .select('*', { count: 'exact', head: true })
        .eq('fantasy_season_id', fantasySeason.id),
      gameweek
        ? supabase
            .from('fantasy_lineups')
            .select('*')
            .eq('fantasy_season_id', fantasySeason.id)
            .eq('gameweek_id', gameweek.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      fetchHasCompleteSeasonLineup(supabase, fantasySeason.id),
    ]);

    const squad = squadRes.data;
    const activeSquadCount = squadCountRes.count ?? (squad ? 1 : 0);
    const squadPlayerIds = (squad?.fantasy_squad_members ?? [])
      .filter((member) => !member.removed_date)
      .map((member) => member.player_id);
    const squadPlayerSet = new Set(squadPlayerIds);

    /** Returns a valid positive-integer player ID, or null for any other value (0, "0", null, undefined, NaN). */
    function getPositivePlayerId(value: unknown): number | null {
      const n = typeof value === 'number' ? value : Number(value);
      return Number.isInteger(n) && n > 0 ? n : null;
    }

    const lineupRow = lineupRes.data as Record<string, unknown> | null;
    const slots = ['carry', 'mid', 'offlane', 'support', 'hard_support'] as const;
    const starterIds = lineupRow
      ? slots
          .map((s) => getPositivePlayerId(lineupRow[`${s}_id`]))
          .filter((id): id is number => id !== null)
      : [];

    const benchAndReserveIds = getBenchAndReserveIds(lineupRow, starterIds, squadPlayerIds);

    // Collect all player IDs needed for prices and player profiles
    const allPricePlayerIds = Array.from(new Set([...squadPlayerIds, ...starterIds]));
    const allDetailPlayerIds = Array.from(
      new Set([
        ...starterIds,
        ...benchAndReserveIds,
        ...(lineupRow?.captain_player_id ? [getPositivePlayerId(lineupRow.captain_player_id)].filter((id): id is number => id !== null) : []),
        ...(lineupRow?.vice_captain_player_id ? [getPositivePlayerId(lineupRow.vice_captain_player_id)].filter((id): id is number => id !== null) : []),
      ])
    );

    type StarterQueryPlayer = {
      id: number;
      name: string;
      in_game_name: string | null;
      primary_role: string;
      profile_image_url: string | null;
      team_id: number | null;
      data_provider_id: string | null;
      professional_teams: { name: string } | null;
    };

    // Phase 3: Parallel prices and player details
    const [pricesRes, playersRes] = await Promise.all([
      allPricePlayerIds.length > 0
        ? supabase
            .from('player_prices')
            .select('player_id, price, gameweek_id')
            .eq('season_id', fantasySeason.season_id)
            .in('player_id', allPricePlayerIds)
            .order('gameweek_id', { ascending: false })
            .limit(allPricePlayerIds.length * 5)
        : Promise.resolve({ data: [] }),
      allDetailPlayerIds.length > 0
        ? (supabase
            .from('professional_players')
            .select('id, name, in_game_name, primary_role, profile_image_url, team_id, data_provider_id, professional_teams(name)')
            .in('id', allDetailPlayerIds) as unknown as Promise<{ data: StarterQueryPlayer[] | null }>)
        : Promise.resolve({ data: [] }),
    ]);

    // Build latest prices lookup map
    const latestPrices = new Map<number, number>();
    for (const price of pricesRes.data ?? []) {
      if (!latestPrices.has(price.player_id)) {
        latestPrices.set(price.player_id, Number(price.price ?? 0));
      }
    }

    const squadValue = squadPlayerIds.reduce((total, playerId) => total + (latestPrices.get(playerId) ?? 0), 0);

    // Build players lookup map
    const playerMap = new Map((playersRes.data ?? []).map((p) => [p.id, p]));
    const benchTeamIds = resolveBenchTeamIds(benchAndReserveIds, playerMap);
    const starterProviderIds = starterIds
      .map((id) => playerMap.get(id)?.data_provider_id ?? null);
    const equivalentProviderIds = getEquivalentProviderIds(...starterProviderIds);
    const { data: relatedPlayers } = equivalentProviderIds.length > 0
      ? await supabase
        .from('professional_players')
        .select('id, data_provider_id')
        .in('data_provider_id', equivalentProviderIds)
      : { data: [] };
    const relatedPlayerIds = getRelatedPlayerIds([
      ...(playersRes.data ?? []).map((player) => ({
        id: player.id,
        data_provider_id: player.data_provider_id,
      })),
      ...((relatedPlayers ?? []) as Array<{ id: number; data_provider_id: string | null }>),
    ]);
    const performancePlayerIds = [...new Set(starterIds.flatMap((id) => relatedPlayerIds.get(id) ?? [id]))];

    // Resolve captain and vice-captain from playerMap
    let captain: { name: string; primary_role: string } | null = null;
    let viceCaptain: { name: string; primary_role: string } | null = null;

    if (lineupRow?.captain_player_id) {
      const cap = playerMap.get(Number(lineupRow.captain_player_id));
      if (cap) captain = { name: cap.name, primary_role: cap.primary_role };
    }
    if (lineupRow?.vice_captain_player_id) {
      const vcap = playerMap.get(Number(lineupRow.vice_captain_player_id));
      if (vcap) viceCaptain = { name: vcap.name, primary_role: vcap.primary_role };
    }

    // Resolve starters
    const starterObjects = lineupRow
      ? slots
          .map((slot) => {
            const pid = lineupRow[`${slot}_id`];
            const p = pid ? playerMap.get(Number(pid)) : null;
            if (!p) return null;
            return {
              id: p.id,
              slot,
              name: p.name,
              in_game_name: p.in_game_name,
              primary_role: p.primary_role,
              profile_image_url: p.profile_image_url || null,
              current_price: latestPrices.get(p.id) ?? 0,
              is_captain: lineupRow.captain_player_id === p.id,
              is_vice_captain: lineupRow.vice_captain_player_id === p.id,
              transferred_out: Boolean(squad && !squadPlayerSet.has(p.id)),
              team_id: p.team_id ?? null,
              team_name: p.professional_teams?.name || null,
              gw_points: null as number | null,
              score_breakdown: null as {
                combat: number; economy: number; objective: number;
                teamfight: number; win: number; series: number; performance: number;
                consistency: number; penalty: number; total: number;
              } | null,
              prev_gw_points: null as number | null,
            };
          })
          .filter(Boolean)
      : [];

    // Fetch current and previous GW scores together once the starter IDs are known.
    if (starterObjects.length > 0) {
      type BreakdownRow = {
        player_id: number;
        fantasy_points_breakdown: {
          combat_points: number | null;
          economy_points: number | null;
          objective_points: number | null;
          teamfight_points: number | null;
          win_points: number | null;
          series_points: number | null;
          performance_index_points: number | null;
          consistency_points: number | null;
          penalty_points: number | null;
          total_points: number | null;
        } | null;
      };
      type PrevPerfRow = {
        player_id: number;
        fantasy_points_breakdown: { total_points: number | null } | null;
      };
      type PerformanceQueryResult<Row> = {
        data: Row[] | null;
        error: { message: string } | null;
      };

      const previousGameweek = previousClosedGameweek && gameweek && previousClosedGameweek.id !== gameweek.id
        ? previousClosedGameweek
        : null;

      const currentPerformancesPromise: Promise<PerformanceQueryResult<BreakdownRow>> = gameweek
        ? (supabase
            .from('player_performances')
            .select('player_id, fantasy_points_breakdown(combat_points, economy_points, objective_points, teamfight_points, win_points, series_points, performance_index_points, consistency_points, penalty_points, total_points)')
            .eq('gameweek_id', gameweek.id)
            .in('player_id', performancePlayerIds) as unknown as Promise<PerformanceQueryResult<BreakdownRow>>)
        : Promise.resolve({ data: null, error: null });
      const previousPerformancesPromise: Promise<PerformanceQueryResult<PrevPerfRow>> = previousGameweek
        ? (supabase
            .from('player_performances')
            .select('player_id, fantasy_points_breakdown(total_points)')
            .eq('gameweek_id', previousGameweek.id)
            .in('player_id', performancePlayerIds) as unknown as Promise<PerformanceQueryResult<PrevPerfRow>>)
        : Promise.resolve({ data: null, error: null });
      const [currentPerformancesRes, previousPerformancesRes] = await Promise.all([
        currentPerformancesPromise,
        previousPerformancesPromise,
      ]);

      const { data: perfRows, error: perfError } = currentPerformancesRes;
      if (perfError) throw new Error(`Failed to fetch gameweek player scores: ${perfError.message}`);
      const { data: prevPerfRows, error: prevPerfError } = previousPerformancesRes;
      if (prevPerfError) {
        console.warn('Unable to fetch previous gameweek player scores:', prevPerfError.message);
      }

      if (perfRows && Array.isArray(perfRows)) {
        const breakdownMap = aggregatePlayerGameweekBreakdowns(
          perfRows as BreakdownRow[],
          relatedPlayerIds,
        );

        starterObjects.forEach((starter) => {
          if (!starter) return;
          const bd = breakdownMap.get(starter.id);
          if (bd) {
            starter.gw_points = bd.total;
            starter.score_breakdown = {
              combat: bd.combat,
              economy: bd.economy,
              objective: bd.objective,
              teamfight: bd.teamfight,
              win: bd.win,
              series: bd.series,
              performance: bd.performance,
              consistency: bd.consistency,
              penalty: bd.penalty,
              total: bd.total,
            };
          }
        });
      }

      if (prevPerfRows && Array.isArray(prevPerfRows)) {
        const prevTotals = new Map<number, number>();
        for (const row of prevPerfRows as PrevPerfRow[]) {
          const pts = row.fantasy_points_breakdown?.total_points;
          if (pts != null) {
            for (const playerId of relatedPlayerIds.get(row.player_id) ?? [row.player_id]) {
              prevTotals.set(playerId, (prevTotals.get(playerId) ?? 0) + pts);
            }
          }
        }
        starterObjects.forEach((starter) => {
          if (!starter) return;
          const prev = prevTotals.get(starter.id);
          starter.prev_gw_points = prev ?? null;
        });
      }
    }

    const starters = starterObjects;

    const dashboardData = {
      fantasySeasonId: fantasySeason.id,
      displayName,
      gameweek,
      totalPoints: fantasySeason.total_points || 0,
      globalRank: fantasySeason.global_rank,
      gameweekPointsDelta: dashboardStatTrends.gameweekPointsDelta,
      gameweekRankMovement: dashboardStatTrends.gameweekRankMovement,
      dashboardTrendStatus: dashboardStatTrends.status,
      targetPoints: fantasySeason.target_points ?? null,
      targetRank: fantasySeason.target_rank ?? null,
      bankBalance: Number(fantasySeason.budget || 0),
      squadValue,
      freeTransfers,
      activeSquadCount: activeSquadCount || 0,
      ownedPlayerCount: squadPlayerIds.length,
      squadName: (squad && 'name' in squad && typeof squad.name === 'string') ? squad.name : 'My Fantasy Squad',
      captain,
      viceCaptain,
      starters,
      benchTeamIds,
      hasCompleteLineup:
        hasCompleteSeasonLineup || (starters.length === 5 && Boolean(captain)),
      leagueStandings: leagues || [],
    };
    const response = NextResponse.json(dashboardData, { headers: PRIVATE_CACHE_HEADERS });
    applyRefreshedTokens(response, user);
    return response;

  } catch (error: unknown) {
    if (isAuthError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: PRIVATE_CACHE_HEADERS },
      );
    }
    return NextResponse.json(
      { error: 'An unexpected error occurred.' },
      { status: 500, headers: PRIVATE_CACHE_HEADERS },
    );
  }
}

export const GET = withApiTelemetry('GET', '/api/dashboard/stats', getHandler);

import Link from 'next/link';
import { Trophy, ArrowRight } from 'lucide-react';
import { cookies } from 'next/headers';
import { createSupabaseAuthClient, getSupabaseServerClient } from '@/lib/db/supabase-server';
import { getOrCreateFantasySeason } from '@/lib/fantasy-season';
import { aggregatePlayerGameweekBreakdowns } from '@/lib/player-gameweek-breakdown';
import { getEquivalentProviderIds, getRelatedPlayerIds } from '@/lib/jobs/player-identity';
import { getGameweekMatchProgress } from '@/lib/dashboard/gameweek-match-progress';
import { fetchGameweekTournaments, isGameweekEndingSoon } from '@/lib/dashboard/gameweek-tournaments';
import { selectDashboardGameweek } from '@/lib/dashboard/gameweek-selection';
import { getBenchAndReserveIds, resolveBenchTeamIds } from '@/lib/dashboard/bench-teams';
import { fetchLeagueRankMovements } from '@/lib/dashboard-league-rank-movements';
import { fetchDashboardStatTrends } from '@/lib/dashboard-stat-trends';
import { fetchHasCompleteSeasonLineup } from '@/lib/dashboard-onboarding';
import type { DashboardData } from '@/types/fantasy';
import type { WhatsNewData, WhatsNewUpdate } from './components/DashboardWhatsNew';
import { DashboardClient } from './components/DashboardClient';

// Force fully dynamic rendering — this page reads auth cookies per-request.
export const dynamic = 'force-dynamic';

/** Read auth cookies and return the user ID, or null on failure.
 *  Mirrors the refresh-token fallback in auth-utils.ts so that
 *  an expired access token with a valid refresh token still works. */
async function getServerUserId(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('sb-auth-token')?.value;
    const refreshToken = cookieStore.get('sb-refresh-token')?.value;

    // Nothing at all → unauthenticated
    if (!token && !refreshToken) return null;

    const authClient = createSupabaseAuthClient();

    // Try the access token first
    if (token) {
      const { data, error } = await authClient.auth.getUser(token);
      if (!error && data.user?.id) return data.user.id;
    }

    // Access token missing or expired — try refreshing via the refresh token
    if (refreshToken) {
      const rt: string = refreshToken;
      const { data: refreshed, error: refreshError } = await authClient.auth.refreshSession({
        refresh_token: rt,
      });
      if (!refreshError && refreshed.user?.id) return refreshed.user.id;
    }

    return null;
  } catch {
    return null;
  }
}

/** Fetch all dashboard stats server-side (mirrors the /api/dashboard/stats route logic). */
async function fetchDashboardData(userId: string): Promise<DashboardData | null> {
  try {
    const supabase = getSupabaseServerClient();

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

    // Phase 1: Parallel initial queries
    const [fantasySeason, gameweeksRes, previousClosedGameweekRes, leaguesRes, profileRes] = await Promise.all([
      getOrCreateFantasySeason(supabase, userId),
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
        .select('rank, points, leagues(id, name)')
        .eq('user_id', userId)
        .limit(3),
      supabase
        .from('users')
        .select('display_name, username')
        .eq('id', userId)
        .maybeSingle(),
    ]);

    const previousClosedGameweek = previousClosedGameweekRes.data?.[0] ?? null;
    const gameweek = selectDashboardGameweek(
      gameweeksRes.data ?? [],
      previousClosedGameweek,
    );
    const displayName = profileRes.data?.display_name?.trim() || profileRes.data?.username || null;

    // Normalise the Supabase join shape to match LeagueStanding[]
    const leagueRows = leaguesRes.data ?? [];
    const leagueIds = leagueRows
      .map((l) => {
        const league = Array.isArray(l.leagues) ? l.leagues[0] : l.leagues;
        return league?.id;
      })
      .filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0);
    const [leagueRankMovements, dashboardStatTrends] = fantasySeason?.id
      ? await Promise.all([
          fetchLeagueRankMovements(supabase, userId, fantasySeason.id, leagueIds),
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
    const leagues: import('@/types/fantasy').LeagueStanding[] = leagueRows.map((l) => {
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
      return {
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
    }

    const freeTransfers = fantasySeason.free_transfers ?? 2;

    // Phase 2: Squad + lineup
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
    const allPricePlayerIds = Array.from(new Set([...squadPlayerIds, ...starterIds]));
    const allDetailPlayerIds = Array.from(
      new Set([
        ...starterIds,
        ...benchAndReserveIds,
        ...(lineupRow?.captain_player_id ? [getPositivePlayerId(lineupRow.captain_player_id)].filter((id): id is number => id !== null) : []),
        ...(lineupRow?.vice_captain_player_id ? [getPositivePlayerId(lineupRow.vice_captain_player_id)].filter((id): id is number => id !== null) : []),
      ])
    );

    // Phase 3: Prices + player details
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

    const latestPrices = new Map<number, number>();
    for (const price of (pricesRes.data ?? []) as { player_id: number; price: number; gameweek_id: number }[]) {
      if (!latestPrices.has(price.player_id)) {
        latestPrices.set(price.player_id, Number(price.price ?? 0));
      }
    }

    const squadValue = squadPlayerIds.reduce((total, playerId) => total + (latestPrices.get(playerId) ?? 0), 0);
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

    const starterObjects: import('@/types/fantasy').DashboardStarter[] = (lineupRow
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
          .filter((s): s is NonNullable<typeof s> => s !== null)
      : []);

    // Fetch GW scores for starters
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

      const previousGameweek =
        previousClosedGameweek && gameweek && previousClosedGameweek.id !== gameweek.id
          ? previousClosedGameweek
          : null;

      const currentPerfPromise: Promise<PerformanceQueryResult<BreakdownRow>> = gameweek
        ? (supabase
            .from('player_performances')
            .select(
              'player_id, fantasy_points_breakdown(combat_points, economy_points, objective_points, teamfight_points, win_points, series_points, performance_index_points, consistency_points, penalty_points, total_points)'
            )
            .eq('gameweek_id', gameweek.id)
            .in('player_id', performancePlayerIds) as unknown as Promise<PerformanceQueryResult<BreakdownRow>>)
        : Promise.resolve({ data: null, error: null });

      const prevPerfPromise: Promise<PerformanceQueryResult<PrevPerfRow>> = previousGameweek
        ? (supabase
            .from('player_performances')
            .select('player_id, fantasy_points_breakdown(total_points)')
            .eq('gameweek_id', previousGameweek.id)
            .in('player_id', performancePlayerIds) as unknown as Promise<PerformanceQueryResult<PrevPerfRow>>)
        : Promise.resolve({ data: null, error: null });

      const [currentPerfRes, prevPerfRes] = await Promise.all([currentPerfPromise, prevPerfPromise]);

      if (currentPerfRes.data && Array.isArray(currentPerfRes.data)) {
        const breakdownMap = aggregatePlayerGameweekBreakdowns(
          currentPerfRes.data as BreakdownRow[],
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

      if (prevPerfRes.data && Array.isArray(prevPerfRes.data)) {
        const prevTotals = new Map<number, number>();
        for (const row of prevPerfRes.data as PrevPerfRow[]) {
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

    return {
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
      squadName: squad && 'name' in squad && typeof squad.name === 'string' ? squad.name : 'My Fantasy Squad',
      captain,
      viceCaptain,
      starters: starterObjects,
      benchTeamIds,
      hasCompleteLineup:
        hasCompleteSeasonLineup || (starterObjects.length === 5 && Boolean(captain)),
      leagueStandings: leagues,
    };
  } catch (err) {
    console.error('[DashboardPage RSC] fetchDashboardData error:', err);
    return null;
  }
}

/** Fetch the What's New data server-side. */
async function fetchWhatsNew(userId: string): Promise<WhatsNewData | null> {
  try {
    const supabase = getSupabaseServerClient();
    const fantasySeason = await getOrCreateFantasySeason(supabase, userId);
    if (!fantasySeason?.season_id) {
      return { gameweek: null, events: [], updates: [] };
    }

    const [gameweeksRes, updatesRes] = await Promise.all([
      supabase
        .from('gameweeks')
        .select('id, gameweek_number, status, start_date, end_date, deadline')
        .eq('season_id', fantasySeason.season_id)
        .in('status', ['active', 'upcoming'])
        .order('start_date', { ascending: true })
        .limit(1),
      supabase
        .from('user_notifications')
        .select('id, type, title, message, created_at, metadata')
        .eq('user_id', userId)
        .eq('is_read', false)
        .in('type', [
          'price_change',
          'system',
          'h2h_result',
          'league_result',
          'player_removed',
          'player_unavailable',
          'live_squad_match',
          'match_finished',
          'match_data_processed',
          'fantasy_points_calculated',
        ])
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    if (gameweeksRes.error) {
      throw new Error(`Failed to fetch current gameweek: ${gameweeksRes.error.message}`);
    }

    const gw = gameweeksRes.data?.[0] ?? null;
    const gameweekTournamentData = gw
      ? await fetchGameweekTournaments(supabase, fantasySeason.season_id, gw.id)
      : { matches: [], tournaments: [] };
    const matchProgress = getGameweekMatchProgress(gameweekTournamentData.matches);

    const now = Date.now();
    const gameweek: WhatsNewData['gameweek'] = gw
      ? {
          id: gw.id,
          number: gw.gameweek_number,
          status: gw.status,
          startsAt: gw.start_date,
          isCurrent: gw.status === 'active',
          endsSoon: isGameweekEndingSoon(gw.status, gw.end_date, now),
          deadline: gw.deadline ?? '',
          matchCount: matchProgress.total,
          matchStatuses: matchProgress.statuses,
          href: `/gameweeks/${gw.id}`,
        }
      : null;

    const events: WhatsNewData['events'] = gameweekTournamentData.tournaments.map((t) => ({
      kind: 'tournament' as const,
      id: t.id,
      title: t.name,
      startedAt: `${t.start_date}T00:00:00.000Z`,
      href: `/tournaments/${t.id}`,
      tier: t.tier ?? null,
      seriesCount: t.seriesCount,
      matchCount: t.matchCount,
      bestOfFormats: t.bestOfFormats,
    }));

    const updates: WhatsNewData['updates'] = (updatesRes.data ?? []).map((n) => {
      const meta = n.metadata as Record<string, unknown> | null;
      const playerId = meta?.player_id ? Number(meta.player_id) : 0;
      const leagueId = meta?.league_id ? Number(meta.league_id) : 0;
      const matchId = meta?.match_id ? Number(meta.match_id) : 0;

      let href = '/dashboard';
      if (n.type === 'season_ended') {
        href = '/season-recap';
      } else if ([
        'live_squad_match',
        'match_finished',
        'match_data_processed',
        'fantasy_points_calculated',
      ].includes(n.type)) {
        href = Number.isSafeInteger(matchId) && matchId > 0 ? `/matches/${matchId}` : '/matches';
      } else if (leagueId > 0) {
        href = `/leagues?leagueId=${leagueId}`;
      } else if (n.type === 'player_removed') {
        href = '/transfers';
      } else if (playerId > 0) {
        href = meta?.action === 'swap_required' ? '/transfers' : `/players/${playerId}`;
      }

      let kind: WhatsNewUpdate['kind'] = 'availability';
      if (n.type === 'season_ended') {
        href = '/season-recap';
      } else if ([
        'live_squad_match',
        'match_finished',
        'match_data_processed',
        'fantasy_points_calculated',
      ].includes(n.type)) {
        kind = 'live_match';
      } else if (n.type === 'price_change') {
        kind = 'price_change';
      } else if (leagueId > 0 || n.type === 'h2h_result' || n.type === 'league_result') {
        kind = 'league';
      }

      return {
        id: n.id,
        kind,
        title: n.title,
        message: n.message,
        createdAt: n.created_at,
        href,
      };
    });

    return { gameweek, events, updates };
  } catch (err) {
    console.error('[DashboardPage RSC] fetchWhatsNew error:', err);
    return null;
  }
}

async function fetchSeasonEndBannerState(): Promise<{
  endedSeasonName: string;
  nextSeasonName: string | null;
  nextSeasonStartDate: string | null;
} | null> {
  try {
    const supabase = getSupabaseServerClient();
    const { data: seasons, error } = await supabase
      .from('seasons')
      .select('id, name, status, start_date')
      .order('id', { ascending: false })
      .limit(10);
    if (error || !Array.isArray(seasons) || seasons.length === 0) return null;

    const typed = seasons as Array<{ id: number; name: string; status: string; start_date: string | null }>;
    if (typed.some((s) => s.status === 'active')) return null;

    const endedSeason = typed.find((s) => s.status === 'ended');
    if (!endedSeason) return null;

    const nextSeason = typed.find((s) => s.status === 'planning') ?? null;
    return {
      endedSeasonName: endedSeason.name || 'Season',
      nextSeasonName: nextSeason?.name ?? null,
      nextSeasonStartDate: nextSeason?.start_date ?? null,
    };
  } catch (err) {
    console.error('[DashboardPage RSC] fetchSeasonEndBannerState error:', err);
    return null;
  }
}

export default async function DashboardPage() {
  const userId = await getServerUserId();

  // If authenticated on the server, fetch data ahead of time.
  // If not authenticated server-side (e.g. mock test tokens like 'e2e-mock-token' or client-only mock routes),
  // do not redirect here; let proxy.ts and DashboardClient's client-side fetchWithAuth handle the session.
  const [initialData, initialWhatsNew, seasonEndBanner] = userId
    ? await Promise.all([
        fetchDashboardData(userId),
        fetchWhatsNew(userId),
        fetchSeasonEndBannerState(),
      ])
    : [null, null, null];

  return (
    <>
      {seasonEndBanner && (
        <section
          aria-label="Season ended notice"
          className="mb-6 flex flex-col gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
                {seasonEndBanner.endedSeasonName} has ended
              </h2>
              <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                {seasonEndBanner.nextSeasonName
                  ? `${seasonEndBanner.nextSeasonName} is coming soon${
                      seasonEndBanner.nextSeasonStartDate
                        ? ` (starts ${new Date(seasonEndBanner.nextSeasonStartDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })})`
                        : ''
                    }. `
                  : 'The next season is coming soon. '}
                View your final results and highlights in your Season Recap.
              </p>
            </div>
          </div>
          <Link
            href="/season-recap"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            View Season Recap
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      )}
      <DashboardClient
        initialData={initialData}
        initialWhatsNew={initialWhatsNew}
      />
    </>
  );
}

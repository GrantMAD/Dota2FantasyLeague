import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { withApiTelemetry } from '@/lib/api-telemetry';

const ANALYTICS_CACHE_TTL_MS = 30_000;
const MAX_ANALYTICS_CACHE_ENTRIES = 500;
const PRIVATE_CACHE_HEADERS = { 'Cache-Control': 'private, no-store' };
const analyticsCache = new Map<string, { expiresAt: number; payload: unknown }>();

function getCachedAnalytics(userId: string): unknown | undefined {
  const cached = analyticsCache.get(userId);
  if (!cached) return undefined;
  if (cached.expiresAt <= Date.now()) {
    analyticsCache.delete(userId);
    return undefined;
  }
  return cached.payload;
}

function cacheAnalytics(userId: string, payload: unknown): void {
  const now = Date.now();
  for (const [cachedUserId, cached] of analyticsCache) {
    if (cached.expiresAt <= now) analyticsCache.delete(cachedUserId);
  }
  if (!analyticsCache.has(userId) && analyticsCache.size >= MAX_ANALYTICS_CACHE_ENTRIES) {
    const oldestUserId = analyticsCache.keys().next().value;
    if (oldestUserId !== undefined) analyticsCache.delete(oldestUserId);
  }
  analyticsCache.delete(userId);
  analyticsCache.set(userId, { expiresAt: now + ANALYTICS_CACHE_TTL_MS, payload });
}

export function clearAnalyticsCache(): void {
  analyticsCache.clear();
}

interface FantasyBreakdownRow {
  total_points: number | null;
}

interface AnalyticsPlayer {
  id: number;
  name: string | null;
  in_game_name: string | null;
  primary_role: string | null;
  team_id?: number | null;
  professional_teams: { name: string | null } | { name: string | null }[] | null;
}

interface PerformanceAnalyticsRow {
  player_id: number;
  gameweek_id?: number;
  fantasy_points_breakdown: FantasyBreakdownRow | FantasyBreakdownRow[] | null;
  professional_players?: AnalyticsPlayer | AnalyticsPlayer[] | null;
}

function firstRelation<T>(value: T | T[] | null | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

async function getHandler(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const cachedAnalytics = getCachedAnalytics(user.userId);
    if (cachedAnalytics !== undefined) {
      return NextResponse.json(cachedAnalytics, {
        headers: { ...PRIVATE_CACHE_HEADERS, 'X-Analytics-Cache': 'HIT' },
      });
    }

    const supabase = getSupabaseServerClient();

    const { data: season } = await supabase.from('fantasy_seasons')
      .select('id, season_id, budget, total_points, global_rank, free_transfers')
      .eq('user_id', user.userId)
      .maybeSingle();

    if (!season) {
      const emptyAnalytics = {
        user: {
          totalPoints: 0,
          globalRank: null,
          budget: 0,
          squadValue: 0,
          freeTransfers: 0,
        },
        trend: [],
        roleBreakdown: [],
        captainEfficiency: { captainPoints: 0, idealCapPoints: 0, efficiency: 0 },
        market: [],
        dreamTeam: [],
        valueForMoney: [],
      };
      cacheAnalytics(user.userId, emptyAnalytics);
      return NextResponse.json(emptyAnalytics, {
        headers: { ...PRIVATE_CACHE_HEADERS, 'X-Analytics-Cache': 'MISS' },
      });
    }

    const { data: lineups } = await supabase.from('fantasy_lineups')
      .select('gameweek_id, total_points, captain_player_id, vice_captain_player_id, carry_id, mid_id, offlane_id, support_id, hard_support_id')
      .eq('fantasy_season_id', season.id)
      .order('gameweek_id', { ascending: true });

    const recentLineup = (lineups ?? []).at(-1) ?? null;
    const recentGameweekId = recentLineup ? Number(recentLineup.gameweek_id) : null;
    const globalAverageByGameweek = new Map<number, number>();
    const allGameweekIds = Array.from(new Set((lineups ?? []).map((row) => Number(row.gameweek_id))));
    if (allGameweekIds.length) {
      const { data: globalAverages, error: globalAveragesError } = await supabase.rpc(
        'get_global_gameweek_averages',
        { p_gameweek_ids: allGameweekIds },
      );
      if (globalAveragesError) {
        throw Object.assign(
          new Error(`Unable to load global gameweek averages: ${globalAveragesError.message}`),
          { status: 500 },
        );
      }
      for (const row of globalAverages ?? []) {
        globalAverageByGameweek.set(Number(row.gameweek_id), Number(row.global_average ?? 0));
      }
    }

    const { data: standings } = await supabase.from('season_standings')
      .select('gameweek_id, rank')
      .eq('fantasy_season_id', season.id)
      .is('league_id', null);

    const rankByGameweek = new Map<number, number>();
    for (const row of standings ?? []) {
      if (row.gameweek_id != null && row.rank != null) {
        rankByGameweek.set(Number(row.gameweek_id), Number(row.rank));
      }
    }

    const trend = (lineups ?? []).map((row) => {
      const gwId = Number(row.gameweek_id);
      return {
        gameweekId: gwId,
        userScore: Number(row.total_points ?? 0),
        globalAverage: globalAverageByGameweek.get(gwId) ?? 0,
        rank: rankByGameweek.get(gwId) ?? null,
      };
    });

    // Role breakdown: use lineup slot as the authoritative role label and aggregate
    // points across ALL gameweeks so the chart is meaningful even early in the season.
    let roleBreakdown: Array<{ role: string; points: number }> = [];
    if ((lineups ?? []).length > 0) {
      const playerRoleByGameweek = new Map<string, string>();
      const playerIds = new Set<number>();

      for (const lineup of lineups ?? []) {
        const row = lineup as Record<string, unknown>;
        const gameweekId = Number(row.gameweek_id);
        const slots = [
          ['carry_id', 'Carry'],
          ['mid_id', 'Mid'],
          ['offlane_id', 'Offlane'],
          ['support_id', 'Support'],
          ['hard_support_id', 'Hard Support'],
        ] as const;

        for (const [column, role] of slots) {
          const playerId = Number(row[column]);
          if (!Number.isSafeInteger(playerId) || playerId <= 0) continue;
          playerIds.add(playerId);
          playerRoleByGameweek.set(`${gameweekId}:${playerId}`, role);
        }
      }

      const allLineupPlayerIds = Array.from(playerIds);

      if (allLineupPlayerIds.length) {
        // Keep each performance attached to the role used in that game's lineup.
        const { data: allScoreData } = await supabase.from('player_performances')
          .select('player_id, gameweek_id, fantasy_points_breakdown(total_points)')
          .in('player_id', allLineupPlayerIds)
          .in('gameweek_id', allGameweekIds.length ? allGameweekIds : [0]);
        const scoreRows = (allScoreData ?? []) as PerformanceAnalyticsRow[];

        const totals = new Map<string, number>();
        ['Carry', 'Mid', 'Offlane', 'Support', 'Hard Support'].forEach((r) => totals.set(r, 0));

        for (const row of scoreRows) {
          const role = playerRoleByGameweek.get(`${Number(row.gameweek_id)}:${Number(row.player_id)}`);
          if (!role) continue;
          const breakdown = firstRelation(row.fantasy_points_breakdown);
          const pts = Number(breakdown?.total_points ?? 0);
          totals.set(role, (totals.get(role) ?? 0) + pts);
        }

        roleBreakdown = Array.from(totals.entries()).map(([role, points]) => ({
          role,
          points: Number(points.toFixed(1)),
        }));
      }
    }

    let captainEfficiency = { captainPoints: 0, idealCapPoints: 0, efficiency: 0 };
    if (recentLineup && recentLineup.captain_player_id) {
      const { data: captainScoreData } = await supabase.from('player_performances')
        .select('fantasy_points_breakdown(total_points)')
        .eq('player_id', recentLineup.captain_player_id)
        .eq('gameweek_id', recentGameweekId);
      const captainScores = (captainScoreData ?? []) as Pick<PerformanceAnalyticsRow, 'fantasy_points_breakdown'>[];

      const rawCapPoints = captainScores.reduce((sum, row) => sum + Number(firstRelation(row.fantasy_points_breakdown)?.total_points ?? 0), 0);
      const captainPoints = rawCapPoints * 2;

      const starterIds = [
        recentLineup.carry_id,
        recentLineup.mid_id,
        recentLineup.offlane_id,
        recentLineup.support_id,
        recentLineup.hard_support_id,
      ].filter(Boolean);

      const { data: lineupPlayerScoreData } = await supabase.from('player_performances')
        .select('player_id, fantasy_points_breakdown(total_points)')
        .in('player_id', starterIds)
        .eq('gameweek_id', recentGameweekId);
      const lineupPlayerScores = (lineupPlayerScoreData ?? []) as PerformanceAnalyticsRow[];

      const lineupPlayerTotals = new Map<number, number>();
      for (const row of lineupPlayerScores ?? []) {
        const pId = Number(row.player_id);
        const pts = Number(firstRelation(row.fantasy_points_breakdown)?.total_points ?? 0);
        lineupPlayerTotals.set(pId, (lineupPlayerTotals.get(pId) ?? 0) + pts);
      }

      const bestStarterPoints = Array.from(lineupPlayerTotals.values()).reduce((max, pts) => Math.max(max, pts), 0);
      const idealCapPoints = bestStarterPoints * 2;
      const efficiency = idealCapPoints > 0 ? Number(((captainPoints / idealCapPoints) * 100).toFixed(1)) : (captainPoints > 0 ? 100 : 0);

      captainEfficiency = {
        captainPoints: Number(captainPoints.toFixed(1)),
        idealCapPoints: Number(idealCapPoints.toFixed(1)),
        efficiency,
      };
    }

    const { data: squadMembers } = await supabase.from('fantasy_squads')
      .select('id, fantasy_squad_members(player_id, removed_date)')
      .eq('fantasy_season_id', season.id)
      .maybeSingle();

    const activePlayerIds = (squadMembers?.fantasy_squad_members ?? [])
      .filter((member) => !member.removed_date)
      .map((member) => Number(member.player_id));

    let squadValue = 0;
    if (activePlayerIds.length) {
      const { data: latestPrices } = await supabase.from('player_prices')
        .select('player_id, price, gameweek_id')
        .eq('season_id', season.season_id)
        .in('player_id', activePlayerIds)
        .order('gameweek_id', { ascending: false })
        .limit(activePlayerIds.length * 5);

      const latestByPlayer = new Map<number, number>();
      for (const row of latestPrices ?? []) {
        if (!latestByPlayer.has(Number(row.player_id))) {
          latestByPlayer.set(Number(row.player_id), Number(row.price ?? 0));
        }
      }
      squadValue = activePlayerIds.reduce((sum, playerId) => sum + (latestByPlayer.get(playerId) ?? 0), 0);
    }

    const { data: seasonGameweeks, error: gameweeksError } = await supabase.from('gameweeks')
      .select('id, gameweek_number, status')
      .eq('season_id', season.season_id)
      .order('gameweek_number', { ascending: false });
    if (gameweeksError) {
      throw Object.assign(
        new Error(`Unable to resolve analytics gameweek: ${gameweeksError.message}`),
        { status: 500 },
      );
    }

    const orderedGameweeks = seasonGameweeks ?? [];
    const activeGameweeks = orderedGameweeks.filter((gameweek) => gameweek.status === 'active');
    const completedGameweeks = orderedGameweeks.filter(
      (gameweek) => gameweek.status === 'closed' || gameweek.status === 'locked',
    );
    const otherGameweeks = orderedGameweeks.filter(
      (gameweek) => gameweek.status !== 'active' && gameweek.status !== 'closed' && gameweek.status !== 'locked',
    );
    const gameweekPriority = [...activeGameweeks, ...completedGameweeks, ...otherGameweeks];
    let targetGameweekId: number | null = null;

    // Prefer the active gameweek when it has score breakdowns; otherwise use
    // the latest scored gameweek instead of a future lineup.
    if (gameweekPriority.length > 0) {
      const { data: scoredPerformances, error: scoreCheckError } = await supabase
        .from('player_performances')
        .select('gameweek_id, fantasy_points_breakdown(total_points)')
        .in('gameweek_id', gameweekPriority.map((gameweek) => gameweek.id));
      if (scoreCheckError) {
        throw Object.assign(
          new Error(`Unable to check gameweek scores: ${scoreCheckError.message}`),
          { status: 500 },
        );
      }

      const scoredGameweekIds = new Set(
        (scoredPerformances ?? [])
          .filter((performance) => firstRelation(performance.fantasy_points_breakdown) !== undefined)
          .map((performance) => Number(performance.gameweek_id)),
      );
      const scoredGameweek = gameweekPriority.find((gameweek) => scoredGameweekIds.has(Number(gameweek.id)));
      targetGameweekId = scoredGameweek ? Number(scoredGameweek.id) : null;
    }

    const market = [] as Array<{ playerName: string; team: string; role: string; ownership: number; price: number; roi: number; }>; 
    let dreamTeam: Array<{ playerName: string; team: string; role: string; points: number; price: number; roi: number }> = [];

    if (targetGameweekId) {
      // Consolidate market ROI and Dream Team into a single performance query
      const { data: performanceData } = await supabase.from('player_performances')
        .select('player_id, fantasy_points_breakdown(total_points), professional_players(id, name, in_game_name, team_id, primary_role, professional_teams(name))')
        .eq('gameweek_id', targetGameweekId)
        .not('fantasy_points_breakdown', 'is', null)
        .limit(300);
      const perfRows = (performanceData ?? []) as PerformanceAnalyticsRow[];

      const perfTotalsByPlayer = new Map<number, { player: AnalyticsPlayer; points: number }>();
      for (const row of perfRows) {
        const p = firstRelation(row.professional_players);
        const team = firstRelation(p?.professional_teams);
        // Filter out players who do not have an active team or are free agents
        if (!p || !p.team_id || !team?.name) continue;

        const pId = Number(row.player_id);
        const pts = Number(firstRelation(row.fantasy_points_breakdown)?.total_points ?? 0);
        const existing = perfTotalsByPlayer.get(pId);
        if (existing) {
          existing.points += pts;
        } else {
          perfTotalsByPlayer.set(pId, { player: p, points: pts });
        }
      }

      // Fetch prices and ownership for these scoring players
      const scoringPlayerIds = Array.from(perfTotalsByPlayer.keys());
      const { data: scoringPlayerPrices } = await supabase.from('player_prices')
        .select('player_id, price, ownership_percentage')
        .in('player_id', scoringPlayerIds.length ? scoringPlayerIds : [0]);

      const priceMap = new Map<number, { price: number; ownership: number }>();
      for (const p of scoringPlayerPrices ?? []) {
        priceMap.set(Number(p.player_id), {
          price: Number(p.price ?? 5.0),
          ownership: Number(p.ownership_percentage ?? 0),
        });
      }

      for (const [pId, { player: p, points }] of perfTotalsByPlayer.entries()) {
        const team = firstRelation(p.professional_teams);
        const priceInfo = priceMap.get(pId) ?? { price: 5.0, ownership: 0 };
        const price = priceInfo.price || 5.0;
        const ownership = priceInfo.ownership;
        const roi = Number(((points / price) * 10).toFixed(2));
        const displayName = (p.in_game_name && p.in_game_name !== 'Player (Unknown)')
          ? p.in_game_name
          : (p.name && p.name !== 'Player (Unknown)' ? p.name : `Player #${pId}`);

        market.push({
          playerName: displayName,
          team: team?.name || 'Unknown',
          role: p.primary_role || 'Support',
          ownership,
          price,
          roi,
        });
      }

      market.sort((a, b) => b.roi - a.roi);

      // Build Dream Team following authentic lineup rules:
      // 5 Starters: 1 Carry, 1 Mid, 1 Offlane, 1 Support, 1 Hard Support
      // 3 Bench: Next 3 highest-scoring players regardless of role
      const allScorers = Array.from(perfTotalsByPlayer.entries()).map(([pId, entry]) => ({
        id: pId,
        player: entry.player,
        points: entry.points,
        role: entry.player.primary_role || 'Support',
      }));

      // Sort descending by points
      allScorers.sort((a, b) => b.points - a.points);

      const chosenIds = new Set<number>();
      const starters: Array<(typeof allScorers)[number] & { assignedRole: string }> = [];
      const requiredRoles = ['Carry', 'Mid', 'Offlane', 'Support', 'Hard Support'];

      for (const reqRole of requiredRoles) {
        let bestForRole = allScorers.find((s) => !chosenIds.has(s.id) && s.role === reqRole);
        // If 'Hard Support' is not directly tagged on players, assign the best remaining Support player
        if (!bestForRole && reqRole === 'Hard Support') {
          bestForRole = allScorers.find((s) => !chosenIds.has(s.id) && (s.role === 'Support' || s.role === 'Hard Support'));
        }
        if (bestForRole) {
          chosenIds.add(bestForRole.id);
          starters.push({ ...bestForRole, assignedRole: reqRole });
        }
      }

      // Fill any remaining starter slots with next highest scorers if a role was absent
      while (starters.length < 5 && chosenIds.size < allScorers.length) {
        const nextBest = allScorers.find((s) => !chosenIds.has(s.id));
        if (!nextBest) break;
        chosenIds.add(nextBest.id);
        const unassignedRole = requiredRoles.find((r) => !starters.some((s) => s.assignedRole === r)) || nextBest.role;
        starters.push({ ...nextBest, assignedRole: unassignedRole });
      }

      // Next 3 highest scoring remaining players for bench
      const bench: Array<(typeof allScorers)[number] & { assignedRole: string }> = [];
      for (const scorer of allScorers) {
        if (!chosenIds.has(scorer.id) && bench.length < 3) {
          chosenIds.add(scorer.id);
          bench.push({ ...scorer, assignedRole: scorer.role });
        }
      }

      dreamTeam = [...starters, ...bench].map(({ id, player: p, points, role, assignedRole }) => {
        const team = firstRelation(p.professional_teams);
        const displayName = (p.in_game_name && p.in_game_name !== 'Player (Unknown)')
          ? p.in_game_name
          : (p.name && p.name !== 'Player (Unknown)' ? p.name : `Player #${p.id || '?'}`);
        const price = priceMap.get(id)?.price || 5.0;
        return {
          playerName: displayName,
          team: team?.name || 'Unknown',
          role: assignedRole || role || p.primary_role || 'Support',
          points: Number(points.toFixed(1)),
          price,
          roi: Number(((points / price) * 10).toFixed(2)),
        };
      });
    }

    const analytics = {
      user: {
        totalPoints: Number(season.total_points ?? 0),
        globalRank: season.global_rank ?? null,
        budget: Number(season.budget ?? 0),
        squadValue,
        freeTransfers: Number(season.free_transfers ?? 0),
      },
      trend,
      roleBreakdown,
      captainEfficiency,
      market: market.slice(0, 6),
      dreamTeam,
      valueForMoney: market.slice(0, 5),
    };
    cacheAnalytics(user.userId, analytics);
    return NextResponse.json(analytics, {
      headers: { ...PRIVATE_CACHE_HEADERS, 'X-Analytics-Cache': 'MISS' },
    });
  } catch (error: unknown) {
    console.error('Analytics route failed:', error);
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status: number }).status)
      : 500;
    return NextResponse.json(
      { error: 'Unable to load analytics.' },
      { status, headers: PRIVATE_CACHE_HEADERS },
    );
  }
}

export const GET = withApiTelemetry('GET', '/api/analytics', getHandler);

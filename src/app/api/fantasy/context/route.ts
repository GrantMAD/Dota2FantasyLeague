import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, isAuthError } from '@/lib/auth-utils';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { getOrCreateFantasySeason } from '@/lib/fantasy-season';
import { withApiTelemetry } from '@/lib/api-telemetry';


const slots = ['carry', 'mid', 'offlane', 'support', 'hard_support', 'bench_1', 'bench_2', 'bench_3'] as const;
type Slot = (typeof slots)[number];

interface LineupEntry {
  slot: Slot;
  player_id: number;
  is_starter: boolean;
  is_captain: boolean;
  is_vice_captain: boolean;
}

interface RemovedPlayerNotificationRow {
  id: number;
  title: string;
  message: string;
  metadata: { player_name?: string; refund_amount?: number } | null;
  created_at: string;
}

interface FantasyPlayerRow {
  id: number;
  name: string;
  in_game_name: string | null;
  primary_role: string | null;
  profile_image_url: string | null;
  availability_status: string | null;
  availability_reason: string | null;
  current_price: number | null;
  professional_teams: { id: number; name: string; slug: string } | { id: number; name: string; slug: string }[] | null;
}

interface PlayerPriceRow {
  player_id: number;
  price: number | null;
  gameweek_id: number;
}

interface GameweekScoreRow {
  player_id: number;
  gameweek_id: number;
  fantasy_points_breakdown: { total_points: number | null } | { total_points: number | null }[] | null;
}

interface GameweekRow {
  id: number;
  gameweek_number: number;
  status: string;
  start_date: string | null;
  end_date: string | null;
  deadline: string | null;
}

type EnrichedFantasyPlayer = FantasyPlayerRow & {
  current_price: number;
  last_gw_points: number;
  recent_points: number;
  form_trend: 'up' | 'down' | 'flat';
};

function getSlotId(row: Record<string, unknown>, slot: Slot): number | null {
  const value = row[`${slot}_id`];
  return typeof value === 'number' ? value : value ? Number(value) : null;
}

async function getHandler(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const supabase = getSupabaseServerClient();
    const requestedGameweekId = request.nextUrl.searchParams.get('gameweekId');
    const parsedRequestedGameweekId = requestedGameweekId === null ? null : Number(requestedGameweekId);
    if (parsedRequestedGameweekId !== null && (!Number.isInteger(parsedRequestedGameweekId) || parsedRequestedGameweekId <= 0)) {
      return NextResponse.json({ error: 'A valid gameweekId is required.' }, { status: 400 });
    }

    // 1. Fetch user fantasy season (auto-provision if new user)
    const fantasySeason = await getOrCreateFantasySeason(supabase, user.userId);

    if (!fantasySeason || !fantasySeason.id) {
      return NextResponse.json({
        fantasySeasonId: null,
        seasonId: null,
        budget: 100,
        freeTransfers: 2,
        totalPoints: 0,
        globalRank: null,
        gameweek: null,
        defaultGameweekId: null,
        availableGameweeks: [],
        chips: {
          tripleCaptainUsed: false,
          tripleCaptainGameweekId: null,
          tripleCaptainGameweekNumber: null,
          benchBoostUsed: false,
          benchBoostGameweekId: null,
          benchBoostGameweekNumber: null,
          wildcardUsed: false,
          wildcardUsedGameweekId: null,
        },
        lineup: [],
        ownedPlayerIds: [],
        ownedPlayers: [],
      });
    }

    // 1b–4b. Fire all queries that only depend on fantasySeason.id / fantasySeason.season_id in parallel.
    const [
      chipQueryResult,
      gameweekResult,
      squadResult,
      notificationsResult,
    ] = await Promise.all([
      // Chip activation gameweeks
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.from('fantasy_seasons') as any)
        .select('triple_captain_gameweek_id, bench_boost_gameweek_id, wildcard_used_gameweek_id')
        .eq('id', fantasySeason.id)
        .maybeSingle(),
      // All gameweeks for this season
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.from('gameweeks') as any)
        .select('id, gameweek_number, status, start_date, end_date, deadline')
        .eq('season_id', fantasySeason.season_id)
        .order('id', { ascending: true }),
      // Squad and current members
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.from('fantasy_squads') as any)
        .select('id, fantasy_squad_members(player_id, removed_date)')
        .eq('fantasy_season_id', fantasySeason.id)
        .limit(1)
        .maybeSingle(),
      // Recent player-removed notifications
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.from('user_notifications') as any)
        .select('id, title, message, metadata, created_at')
        .eq('user_id', user.userId)
        .eq('type', 'player_removed')
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

    const chipsRow = (!chipQueryResult.error && chipQueryResult.data) ? chipQueryResult.data : {};

    // 2. Resolve gameweeks
    const { data: gameweekRows, error: gameweekError } = gameweekResult;
    if (gameweekError) return NextResponse.json({ error: 'Failed to load gameweeks.' }, { status: 500 });

    const allGws = (gameweekRows || []) as GameweekRow[];
    const now = Date.now();
    const availableGameweeks = allGws.filter((gw) =>
      gw.status === 'active' ||
      (gw.status === 'upcoming' && (!gw.deadline || new Date(gw.deadline).getTime() > now))
    );
    const activeGw = availableGameweeks.find((gw) => gw.status === 'active');
    const upcomingGw = availableGameweeks.find((gw) => gw.status === 'upcoming');
    // If the active GW's deadline has already passed it is locked — prefer the next upcoming GW
    // so users see the lineup they can still edit rather than a frozen historical one.
    const activeGwIsLocked = activeGw
      ? Boolean(activeGw.deadline && new Date(activeGw.deadline).getTime() <= now)
      : true;
    const defaultGw = (activeGwIsLocked ? null : activeGw) ?? upcomingGw ?? activeGw ?? null;
    const targetGw = parsedRequestedGameweekId === null
      ? defaultGw || allGws[allGws.length - 1] || null
      : availableGameweeks.find((gw) => gw.id === parsedRequestedGameweekId) || null;

    if (parsedRequestedGameweekId !== null && !targetGw) {
      return NextResponse.json(
        { error: 'Only the active gameweek or an upcoming gameweek with an open deadline can be selected.' },
        { status: 400 }
      );
    }

    let gameweekInfo = null;
    if (targetGw) {
      const isPastDeadline = Boolean(targetGw.deadline && new Date(targetGw.deadline).getTime() <= now);
      const isLocked = targetGw.status === 'closed' || isPastDeadline;
      gameweekInfo = {
        id: targetGw.id,
        gameweekNumber: targetGw.gameweek_number,
        status: targetGw.status,
        deadline: targetGw.deadline,
        isLocked,
        hasUpcoming: Boolean(upcomingGw),
      };
    }
    const availableGameweekInfo = availableGameweeks.map((gw) => ({
      id: gw.id,
      gameweekNumber: gw.gameweek_number,
      status: gw.status,
      deadline: gw.deadline,
      isLocked: gw.status === 'closed' || Boolean(gw.deadline && new Date(gw.deadline).getTime() <= now),
    }));

    // 3. Resolve squad from parallel fetch
    const { data: squad } = squadResult;

    const ownedPlayerIds: number[] = (squad?.fantasy_squad_members ?? [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((member: any) => !member.removed_date)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((member: any) => Number(member.player_id));

    // 4. Fire lineup + all player enrichment queries in parallel.
    // Lineup players are always a subset of owned players, so we use ownedPlayerIds
    // for player enrichment immediately without waiting for the lineup to resolve.
    const ownedPlayerSet = new Set(ownedPlayerIds);

    const [
      lineupResult,
      playersResult,
      pricesResult,
      scoresResult,
    ] = await Promise.all([
      // Lineup for the target gameweek (skip if no gameweek)
      targetGw
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? (supabase.from('fantasy_lineups') as any)
            .select('*')
            .eq('fantasy_season_id', fantasySeason.id)
            .eq('gameweek_id', targetGw.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      // Player details
      ownedPlayerIds.length > 0
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? (supabase.from('professional_players') as any)
            .select('id, name, in_game_name, primary_role, profile_image_url, availability_status, availability_reason, professional_teams(id, name, slug)')
            .in('id', ownedPlayerIds)
        : Promise.resolve({ data: [], error: null }),
      // Player prices
      ownedPlayerIds.length > 0
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? (supabase.from('player_prices') as any)
            .select('player_id, price, gameweek_id')
            .eq('season_id', fantasySeason.season_id)
            .in('player_id', ownedPlayerIds)
            .order('gameweek_id', { ascending: false })
            .limit(ownedPlayerIds.length * 5)
        : Promise.resolve({ data: [], error: null }),
      // Player performance scores (up to 5 GWs per player)
      ownedPlayerIds.length > 0
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? (supabase.from('player_performances') as any)
            .select('player_id, gameweek_id, fantasy_points_breakdown(total_points)')
            .in('player_id', ownedPlayerIds)
            .order('gameweek_id', { ascending: false })
            .limit(ownedPlayerIds.length * 5)
        : Promise.resolve({ data: [], error: null }),
    ]);

    // 4b. Resolve notifications from parallel fetch
    const { data: removedNotifications } = notificationsResult;

    const removedPlayersNotice = ((removedNotifications ?? []) as RemovedPlayerNotificationRow[]).map((notification) => ({
      id: notification.id,
      playerName: notification.metadata?.player_name || notification.title.replace('Player Removed: ', ''),
      refundAmount: Number(notification.metadata?.refund_amount ?? 5.0),
      message: notification.message,
      createdAt: notification.created_at,
    }));

    // 5. Resolve lineup entries from the fetched lineup row
    let lineupEntries: LineupEntry[] = [];
    const lineupRow = lineupResult.data;
    if (lineupRow) {
      lineupEntries = slots
        .map((slot) => {
          const playerId = getSlotId(lineupRow, slot);
          if (!playerId) return null;
          // If the player is no longer owned (e.g. purged from pool), slot is vacant
          if (!ownedPlayerSet.has(playerId)) return null;
          return {
            slot,
            player_id: playerId,
            is_starter: !slot.startsWith('bench'),
            is_captain: lineupRow.captain_player_id === playerId,
            is_vice_captain: lineupRow.vice_captain_player_id === playerId,
          };
        })
        .filter((entry): entry is LineupEntry => entry !== null);
    }

    // 6. Build player enrichment map from already-fetched data
    const playerMap = new Map<number, EnrichedFantasyPlayer>();
    if (ownedPlayerIds.length > 0) {
      const prices = (pricesResult.data ?? []) as PlayerPriceRow[];
      const rawPerformances = (scoresResult.data ?? []) as GameweekScoreRow[];

      const latestPrices = new Map<number, number>();
      for (const price of prices) {
        if (!latestPrices.has(price.player_id)) {
          latestPrices.set(price.player_id, Number(price.price ?? 0));
        }
      }

      // Aggregate points per player per gameweek (multiple matches in a GW sum together)
      const playerGwScores = new Map<number, Map<number, number>>();
      for (const perf of rawPerformances) {
        const breakdown = perf.fantasy_points_breakdown;
        const pts = Array.isArray(breakdown)
          ? breakdown.reduce((sum: number, b: { total_points: number | null }) => sum + Number(b.total_points ?? 0), 0)
          : Number((breakdown as { total_points: number | null } | null)?.total_points ?? 0);
        const gwMap = playerGwScores.get(perf.player_id) ?? new Map<number, number>();
        gwMap.set(perf.gameweek_id, (gwMap.get(perf.gameweek_id) ?? 0) + pts);
        playerGwScores.set(perf.player_id, gwMap);
      }

      // Build ordered score arrays per player (most recent GW first, up to 5)
      const playerScoresMap = new Map<number, number[]>();
      for (const [pid, gwMap] of playerGwScores) {
        const sorted = Array.from(gwMap.entries())
          .sort((a, b) => b[0] - a[0])
          .slice(0, 5)
          .map(([, pts]) => pts);
        playerScoresMap.set(pid, sorted);
      }

      for (const p of (playersResult.data ?? []) as FantasyPlayerRow[]) {
        const pScores = playerScoresMap.get(p.id) ?? [];
        const lastGwPts = pScores[0] ?? 0;
        const avgPts = pScores.length
          ? Number((pScores.reduce((sum, val) => sum + val, 0) / pScores.length).toFixed(1))
          : 0;

        // Form trend comparing latest score to average
        let trend: 'up' | 'down' | 'flat' = 'flat';
        if (pScores.length >= 2) {
          if (pScores[0] > pScores[1] + 1.0) trend = 'up';
          else if (pScores[0] < pScores[1] - 1.0) trend = 'down';
        }

        playerMap.set(p.id, {
          ...p,
          current_price: latestPrices.get(p.id) ?? Number(p.current_price ?? 0),
          last_gw_points: lastGwPts,
          recent_points: avgPts,
          form_trend: trend,
        });
      }
    }

    // Attach player details to lineup
    const populatedLineup = lineupEntries.map((entry) => ({
      ...entry,
      professional_players: playerMap.get(entry.player_id) || null,
    }));

    const ownedPlayers = ownedPlayerIds
      .map((id) => playerMap.get(id))
      .filter(Boolean);

    return NextResponse.json({
      fantasySeasonId: fantasySeason.id,
      seasonId: fantasySeason.season_id,
      budget: Number(fantasySeason.budget ?? 0),
      freeTransfers: Number(fantasySeason.free_transfers ?? 1),
      totalPoints: Number(fantasySeason.total_points ?? 0),
      globalRank: fantasySeason.global_rank ?? null,
      gameweek: gameweekInfo,
      defaultGameweekId: defaultGw?.id ?? null,
      availableGameweeks: availableGameweekInfo,
      chips: {
        tripleCaptainUsed: chipsRow.triple_captain_gameweek_id != null,
        tripleCaptainGameweekId: chipsRow.triple_captain_gameweek_id ?? null,
        tripleCaptainGameweekNumber: allGws.find((gameweek) =>
          gameweek.id === chipsRow.triple_captain_gameweek_id
        )?.gameweek_number ?? null,
        benchBoostUsed: chipsRow.bench_boost_gameweek_id != null,
        benchBoostGameweekId: chipsRow.bench_boost_gameweek_id ?? null,
        benchBoostGameweekNumber: allGws.find((gameweek) =>
          gameweek.id === chipsRow.bench_boost_gameweek_id
        )?.gameweek_number ?? null,
        wildcardUsed: chipsRow.wildcard_used_gameweek_id != null,
        wildcardUsedGameweekId: chipsRow.wildcard_used_gameweek_id ?? null,
      },
      lineup: populatedLineup,
      ownedPlayerIds,
      ownedPlayers,
      removedPlayersNotice: removedPlayersNotice || [],
    });
  } catch (error: unknown) {
    console.error('[fantasy/context] Unhandled error:', error);
    if (isAuthError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: 'Unable to load fantasy context.' },
      { status: 500 }
    );
  }
}

export const GET = withApiTelemetry('GET', '/api/fantasy/context', getHandler);

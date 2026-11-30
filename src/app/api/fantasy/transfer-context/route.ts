import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { getOrCreateFantasySeason } from '@/lib/fantasy-season';
import { withApiTelemetry } from '@/lib/api-telemetry';


async function getHandler(request: NextRequest) {
  try {
    const { userId } = await verifyAuth(request);
    const supabase = getSupabaseServerClient();
    const fantasySeason = await getOrCreateFantasySeason(supabase, userId);

    if (!fantasySeason || !fantasySeason.id) {
      return NextResponse.json({
        fantasySeasonId: null,
        budget: 100,
        freeTransfers: 2,
        wildcardUsed: false,
        ownedPlayerIds: [],
      });
    }

    // Load the squad alongside wildcard usage; neither query depends on the other.
    const [wildcardResult, squadResult] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.from('fantasy_seasons') as any)
        .select('wildcard_used_gameweek_id')
        .eq('id', fantasySeason.id)
        .maybeSingle(),
      supabase.from('fantasy_squads')
        .select(`
          id,
          fantasy_squad_members(
            player_id,
            cost,
            removed_date,
            professional_players(
              id,
              name,
              in_game_name,
              primary_role,
              profile_image_url,
              team_id,
              current_price,
              availability_status,
              professional_teams(name, logo_url)
            )
          )
        `)
        .eq('fantasy_season_id', fantasySeason.id)
        .limit(1)
        .maybeSingle(),
    ]);

    const { data: wildcardData, error: wildcardError } = wildcardResult;
    if (wildcardError) {
      console.error('[Transfer context] Failed to load Wildcard status:', wildcardError.message);
      return NextResponse.json({ error: 'Failed to load Wildcard status.' }, { status: 500 });
    }

    const wildcardUsedGameweekId = wildcardData?.wildcard_used_gameweek_id ?? null;
    const { data: squadData, error: squadError } = squadResult;
    const squad = squadData as {
      id: number;
      fantasy_squad_members: {
        player_id: number;
        cost: number | string | null;
        removed_date: string | null;
        professional_players: {
          id: number;
          name: string;
          in_game_name: string | null;
          primary_role: string | null;
          profile_image_url: string | null;
          team_id: number | null;
          current_price: number | null;
          availability_status: string | null;
          professional_teams: { name: string; logo_url: string | null } | null;
        } | null;
      }[];
    } | null;
    if (squadError) return NextResponse.json({ error: 'Failed to load squad transfer context.' }, { status: 500 });

    const activeMembers = (squad?.fantasy_squad_members ?? [])
      .filter((member) => !member.removed_date);
    const ownedPlayerIds = activeMembers
      .map((member: { player_id: number }) => member.player_id);

    const priceQuery = ownedPlayerIds.length > 0
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? (supabase.from('player_prices') as any)
        .select('player_id, price')
        .in('player_id', ownedPlayerIds)
        .order('gameweek_id', { ascending: false })
        .limit(ownedPlayerIds.length)
      : Promise.resolve({ data: [], error: null });
    const [wildcardGameweekResult, priceResult] = await Promise.all([
      wildcardUsedGameweekId !== null
        ? supabase
            .from('gameweeks')
            .select('gameweek_number')
            .eq('id', wildcardUsedGameweekId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      priceQuery,
    ]);
    const { data: wildcardGameweek, error: wildcardGameweekError } = wildcardGameweekResult;
    if (wildcardGameweekError) {
      console.error('[Transfer context] Failed to load Wildcard gameweek:', wildcardGameweekError.message);
      return NextResponse.json({ error: 'Failed to load Wildcard usage details.' }, { status: 500 });
    }
    const wildcardUsedGameweekNumber = wildcardGameweek?.gameweek_number ?? null;

    // Resolve current market prices for owned players. The most recent price
    // keeps the sell value aligned with the player list.
    const priceRows = (priceResult.data ?? []) as { player_id: number; price: number }[];
    const priceMap = new Map<number, number>();
    for (const row of priceRows) {
      if (!priceMap.has(row.player_id)) priceMap.set(row.player_id, Number(row.price));
    }
    const ownedPlayerCosts = activeMembers.map((member) => ({
      playerId: member.player_id,
      cost: priceMap.has(member.player_id)
        ? priceMap.get(member.player_id)!
        : (member.cost === null ? null : Number(member.cost)),
    }));

    const currentPriceByPlayerId = new Map(
      ownedPlayerCosts.map(({ playerId, cost }) => [playerId, cost]),
    );
    const ownedPlayers = activeMembers.flatMap((member) => {
      const player = member.professional_players;
      if (!player) return [];
      return [{
        ...player,
        current_price: currentPriceByPlayerId.get(player.id) ?? player.current_price,
        price_history: [],
        recent_points: null,
        gameweek_points: null,
        ownership_percentage: null,
      }];
    });

    return NextResponse.json({
      fantasySeasonId: fantasySeason.id,
      budget: Number(fantasySeason.budget ?? 100),
      freeTransfers: Number(fantasySeason.free_transfers ?? 2),
      wildcardUsed: wildcardUsedGameweekId !== null,
      wildcardUsedGameweekId,
      wildcardUsedGameweekNumber,
      ownedPlayerIds,
      ownedPlayerCosts,
      ownedPlayers,
    });
  } catch (error: unknown) {
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status: number }).status) : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to load transfer context.' }, { status });
  }
}

export const GET = withApiTelemetry('GET', '/api/fantasy/transfer-context', getHandler);

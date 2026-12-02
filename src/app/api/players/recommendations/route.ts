import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils';
import { canUsePremiumFeature } from '@/lib/premium';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { aggregateCompletedGameweekScores, type PerformanceScoreRow } from '@/lib/player-analytics';
import { buildPlayerRecommendations, type PlayerRecommendationCandidate } from '@/lib/player-recommendations';
import { withApiTelemetry } from '@/lib/api-telemetry';

const MAX_CANDIDATES = 120;
const RECOMMENDATION_GAMEWEEKS = 6;

async function getHandler(request: NextRequest) {
  try {
    const auth = await verifyAuth(request);
    const supabase = getSupabaseServerClient();
    const { data: profile } = await (supabase.from('users') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .select('is_premium, subscription_tier')
      .eq('id', auth.userId)
      .maybeSingle();

    if (!canUsePremiumFeature(profile, 'ai-recommendations')) {
      return NextResponse.json({ error: 'Player recommendations require a premium account.' }, { status: 403 });
    }

    const { data: gameweeks, error: gameweeksError } = await supabase.from('gameweeks')
      .select('id')
      .in('status', ['closed', 'locked'])
      .order('id', { ascending: false })
      .limit(RECOMMENDATION_GAMEWEEKS);
    if (gameweeksError) {
      console.error('[Player Recommendations] Failed to load completed gameweeks:', gameweeksError.message);
      return NextResponse.json({ error: 'Failed to load player recommendations.' }, { status: 500 });
    }
    const gameweekIds = (gameweeks ?? []).map((gameweek) => Number(gameweek.id));
    if (!gameweekIds.length) {
      return NextResponse.json({
        recommendations: [],
        filters: ['all', 'differential', 'high_ceiling', 'form_momentum', 'consistent_anchor'],
      });
    }

    const { data: players, error: playersError } = await (supabase.from('professional_players') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .select('id, name, in_game_name, primary_role, current_price, availability_status')
      .eq('availability_status', 'available')
      .not('current_price', 'is', null)
      .order('id', { ascending: true })
      .limit(MAX_CANDIDATES);
    if (playersError) {
      console.error('[Player Recommendations] Failed to load available players:', playersError.message);
      return NextResponse.json({ error: 'Failed to load player recommendations.' }, { status: 500 });
    }

    const playerList = (players ?? []) as Array<{
      id: number;
      name: string;
      in_game_name: string | null;
      primary_role: string | null;
      current_price: number;
      availability_status: string;
    }>;
    const playerIds = playerList.map((player) => Number(player.id));
    if (!playerIds.length) {
      return NextResponse.json({
        recommendations: [],
        filters: ['all', 'differential', 'high_ceiling', 'form_momentum', 'consistent_anchor'],
      });
    }

    const [{ data: priceRows, error: pricesError }, { data: performanceRows, error: performancesError }] = await Promise.all([
      (supabase.from('player_prices') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .select('player_id, gameweek_id, ownership_percentage')
        .in('player_id', playerIds)
        .in('gameweek_id', gameweekIds)
        .order('gameweek_id', { ascending: false })
        .order('id', { ascending: false })
        .limit(MAX_CANDIDATES * 50),
      (supabase.from('player_performances') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .select('player_id, gameweek_id, fantasy_points_breakdown(total_points)')
        .in('player_id', playerIds)
        .in('gameweek_id', gameweekIds),
    ]);

    if (pricesError) {
      console.error('[Player Recommendations] Failed to load ownership history:', pricesError.message);
      return NextResponse.json({ error: 'Failed to load player recommendations.' }, { status: 500 });
    }
    if (performancesError) {
      console.error('[Player Recommendations] Failed to load performance history:', performancesError.message);
      return NextResponse.json({ error: 'Failed to load player recommendations.' }, { status: 500 });
    }

    const ownershipByPlayer = new Map<number, number | null>();
    for (const row of priceRows ?? []) {
      const playerId = Number(row.player_id);
      if (!ownershipByPlayer.has(playerId)) {
        ownershipByPlayer.set(
          playerId,
          row.ownership_percentage === null ? null : Number(row.ownership_percentage),
        );
      }
    }

    const scoreByPlayerAndGameweek = aggregateCompletedGameweekScores(
      (performanceRows ?? []).map((row: {
        player_id: number;
        gameweek_id: number;
        fantasy_points_breakdown: PerformanceScoreRow['fantasy_points_breakdown'];
      }) => ({
        player_id: Number(row.player_id),
        gameweek_id: Number(row.gameweek_id),
        fantasy_points_breakdown: row.fantasy_points_breakdown,
      })),
    );

    const candidates: PlayerRecommendationCandidate[] = playerList.map((player) => ({
      id: Number(player.id),
      name: player.name,
      in_game_name: player.in_game_name,
      primary_role: player.primary_role,
      current_price: Number(player.current_price),
      ownership_percentage: ownershipByPlayer.get(Number(player.id)) ?? null,
      gameweek_points: Array.from(scoreByPlayerAndGameweek.entries())
        .filter(([key]) => key.startsWith(`${player.id}:`))
        .map(([key, points]) => ({
          gameweek_id: Number(key.split(':')[1]),
          points,
        })),
    }));

    return NextResponse.json({
      recommendations: buildPlayerRecommendations(candidates),
      filters: ['all', 'differential', 'high_ceiling', 'form_momentum', 'consistent_anchor'],
    });
  } catch (error: unknown) {
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status: number }).status) : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to load recommendations.' }, { status });
  }
}

export const GET = withApiTelemetry('GET', '/api/players/recommendations', getHandler);

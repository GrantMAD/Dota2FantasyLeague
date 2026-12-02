import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils';
import { canUsePremiumFeature } from '@/lib/premium';
import {
  aggregateCompletedGameweekScores,
  buildPlayerAnalytics,
  type PerformanceScoreRow,
} from '@/lib/player-analytics';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { withApiTelemetry } from '@/lib/api-telemetry';

interface RouteContext { params: Promise<{ id: string }> }

interface PlayerPriceSample {
  gameweek_id: number;
  price: number | null;
}

async function getHandler(request: NextRequest, context: RouteContext) {
  try {
    const auth = await verifyAuth(request);
    const { id } = await context.params;
    const playerId = Number(id);
    if (!Number.isSafeInteger(playerId) || playerId <= 0) {
      return NextResponse.json({ error: 'A valid player ID is required.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    const { data: profile } = await (supabase.from('users') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .select('is_premium, subscription_tier')
      .eq('id', auth.userId)
      .maybeSingle();
    if (!canUsePremiumFeature(profile, 'advanced-analytics')) {
      return NextResponse.json({ error: 'Advanced analytics require a premium account.' }, { status: 403 });
    }

    const { data: gameweeks, error: gameweeksError } = await supabase.from('gameweeks')
      .select('id')
      .in('status', ['closed', 'locked'])
      .order('id', { ascending: false })
      .limit(50);
    if (gameweeksError) {
      console.error('[Player Analytics] Failed to load recent completed gameweeks:', gameweeksError.message);
      return NextResponse.json({ error: 'Failed to load player analytics.' }, { status: 500 });
    }

    const gameweekIds = (gameweeks ?? []).map((gameweek) => Number(gameweek.id));
    if (!gameweekIds.length) {
      return NextResponse.json({
        playerId,
        analytics: buildPlayerAnalytics([]),
      });
    }

    const { data: playerInfo, error: playerInfoError } = await supabase.from('professional_players')
      .select('primary_role')
      .eq('id', playerId)
      .maybeSingle();
    if (playerInfoError) {
      console.error('[Player Analytics] Failed to load player role:', playerInfoError.message);
      return NextResponse.json({ error: 'Failed to load player analytics.' }, { status: 500 });
    }

    const { data: performanceRows, error: performancesError } = await (supabase.from('player_performances') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .select('id, gameweek_id, fantasy_points_breakdown(total_points)')
      .eq('player_id', playerId)
      .in('gameweek_id', gameweekIds)
      .order('gameweek_id', { ascending: true })
      .order('id', { ascending: true });
    if (performancesError) {
      console.error('[Player Analytics] Failed to load player performances:', performancesError.message);
      return NextResponse.json({ error: 'Failed to load player analytics.' }, { status: 500 });
    }

    const playerScores = aggregateCompletedGameweekScores(
      ((performanceRows ?? []).map((row: {
        gameweek_id: number;
        fantasy_points_breakdown: PerformanceScoreRow['fantasy_points_breakdown'];
      }) => ({
        player_id: playerId,
        gameweek_id: Number(row.gameweek_id),
        fantasy_points_breakdown: row.fantasy_points_breakdown,
      }))),
    );

    const { data: prices, error: pricesError } = await (supabase.from('player_prices') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .select('gameweek_id, price')
      .eq('player_id', playerId)
      .in('gameweek_id', gameweekIds)
      .order('gameweek_id', { ascending: true });
    if (pricesError) {
      console.error('[Player Analytics] Failed to load player prices:', pricesError.message);
      return NextResponse.json({ error: 'Failed to load player analytics.' }, { status: 500 });
    }

    const priceByGameweek = new Map<number, number | null>(
      ((prices ?? []) as PlayerPriceSample[]).map((row) => [
        Number(row.gameweek_id),
        row.price === null ? null : Number(row.price),
      ]),
    );

    let roleAverage: number | null = null;
    const role = playerInfo?.primary_role ?? null;
    if (role) {
      const { data: rolePerformanceRows, error: rolePerformancesError } = await (supabase.from('player_performances') as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .select('player_id, gameweek_id, fantasy_points_breakdown(total_points), professional_players!inner(primary_role)')
        .in('gameweek_id', gameweekIds)
        .eq('professional_players.primary_role', role);
      if (rolePerformancesError) {
        console.error('[Player Analytics] Failed to load role benchmark:', rolePerformancesError.message);
        return NextResponse.json({ error: 'Failed to load player analytics.' }, { status: 500 });
      }

      const roleScores = aggregateCompletedGameweekScores(
        (rolePerformanceRows ?? []).map((row: {
          player_id: number;
          gameweek_id: number;
          fantasy_points_breakdown: PerformanceScoreRow['fantasy_points_breakdown'];
        }) => ({
          player_id: Number(row.player_id),
          gameweek_id: Number(row.gameweek_id),
          fantasy_points_breakdown: row.fantasy_points_breakdown,
        })),
      );
      const playerGameweekIds = new Set(
        Array.from(playerScores.keys(), (key) => Number(key.split(':')[1])),
      );
      const matchingRoleScores = Array.from(roleScores.entries())
        .filter(([key]) => playerGameweekIds.has(Number(key.split(':')[1])))
        .map(([, score]) => score);
      if (matchingRoleScores.length) {
        roleAverage = matchingRoleScores.reduce((sum, score) => sum + score, 0) / matchingRoleScores.length;
      }
    }

    const samples = Array.from(playerScores.entries()).map(([key, points]) => {
      const gameweekId = Number(key.split(':')[1]);
      return {
        gameweekId,
        points,
        price: priceByGameweek.get(gameweekId) ?? null,
      };
    });

    return NextResponse.json({
      playerId,
      analytics: buildPlayerAnalytics(samples, { role, roleAverage }),
    });
  } catch (error: unknown) {
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status: number }).status) : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to load player analytics.' }, { status });
  }
}

export const GET = withApiTelemetry('GET', '/api/players/:id/analytics', getHandler);

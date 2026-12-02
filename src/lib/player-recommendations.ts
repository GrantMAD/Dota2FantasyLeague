export type RecommendationType = 'differential' | 'form_momentum' | 'high_ceiling' | 'consistent_anchor';

export interface PlayerRecommendationCandidate {
  id: number;
  name: string;
  in_game_name: string | null;
  primary_role: string | null;
  current_price: number;
  ownership_percentage: number | null;
  gameweek_points: Array<{ gameweek_id: number; points: number }>;
}

export interface PlayerRecommendation {
  id: number;
  name: string;
  in_game_name: string | null;
  primary_role: string;
  current_price: number;
  ownership_percentage: number;
  recommendation_type: RecommendationType;
  reason: string;
  recent_average_points: number;
  recent_gameweeks: number;
}

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1))] ?? 0;
}

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export function buildPlayerRecommendations(
  candidates: PlayerRecommendationCandidate[],
): PlayerRecommendation[] {
  const eligible = candidates.flatMap((candidate) => {
    const ownership = candidate.ownership_percentage;
    if (
      ownership === null
      || !Number.isFinite(ownership)
      || ownership < 0
      || ownership > 100
      || !Number.isFinite(candidate.current_price)
      || candidate.current_price <= 0
    ) return [];

    const gameweekPoints = Array.from(
      new Map(candidate.gameweek_points.map((sample) => [sample.gameweek_id, sample.points])).entries(),
    )
      .map(([gameweek_id, points]) => ({ gameweek_id, points }))
      .filter((sample) => Number.isFinite(sample.points))
      .sort((a, b) => a.gameweek_id - b.gameweek_id);
    if (gameweekPoints.length < 3) return [];

    return [{
      candidate,
      ownership,
      gameweekPoints,
      recent: gameweekPoints.slice(-3),
      ceiling: percentile(gameweekPoints.map((sample) => sample.points), 0.9),
    }];
  });

  if (!eligible.length) return [];
  const highCeilingThreshold = percentile(
    eligible.filter((player) => player.gameweekPoints.length >= 5).map((player) => player.ceiling),
    0.75,
  );

  return eligible.flatMap(({ candidate, ownership, gameweekPoints, recent, ceiling }) => {
    const recentAverage = average(recent.map((sample) => sample.points));
    const allAverage = average(gameweekPoints.map((sample) => sample.points));
    const previous = gameweekPoints.slice(-6, -3);
    const previousAverage = average(previous.map((sample) => sample.points));
    const deviations = gameweekPoints.map((sample) => (sample.points - allAverage) ** 2);
    const coefficientOfVariation = allAverage > 0
      ? Math.sqrt(average(deviations)) / allAverage
      : Number.POSITIVE_INFINITY;

    let recommendationType: RecommendationType;
    let reason: string;
    if (ownership < 15) {
      recommendationType = 'differential';
      reason = `${ownership.toFixed(1)}% ownership; averaged ${recentAverage.toFixed(1)} points per gameweek over the last ${recent.length} completed gameweeks.`;
    } else if (gameweekPoints.length >= 5 && ceiling > highCeilingThreshold) {
      recommendationType = 'high_ceiling';
      reason = `Historical 90th-percentile score of ${ceiling.toFixed(1)} points across ${gameweekPoints.length} completed gameweeks; recent average ${recentAverage.toFixed(1)} points.`;
    } else if (previous.length === 3 && recentAverage > previousAverage) {
      recommendationType = 'form_momentum';
      reason = `Recent form improved to ${recentAverage.toFixed(1)} points per gameweek from ${previousAverage.toFixed(1)} over the previous three.`;
    } else if (gameweekPoints.length >= 5 && coefficientOfVariation <= 0.35) {
      recommendationType = 'consistent_anchor';
      reason = `Low historical score variation across ${gameweekPoints.length} completed gameweeks, averaging ${allAverage.toFixed(1)} points.`;
    } else {
      return [];
    }

    return [{
      id: candidate.id,
      name: candidate.name,
      in_game_name: candidate.in_game_name,
      primary_role: candidate.primary_role ?? 'Unassigned',
      current_price: candidate.current_price,
      ownership_percentage: ownership,
      recommendation_type: recommendationType,
      reason,
      recent_average_points: Number(recentAverage.toFixed(1)),
      recent_gameweeks: recent.length,
    }];
  }).sort((a, b) => {
    const categoryOrder: Record<RecommendationType, number> = {
      differential: 0,
      high_ceiling: 1,
      form_momentum: 2,
      consistent_anchor: 3,
    };
    return categoryOrder[a.recommendation_type] - categoryOrder[b.recommendation_type]
      || b.recent_average_points - a.recent_average_points;
  }).slice(0, 12);
}

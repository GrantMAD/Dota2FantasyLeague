export interface PlayerAnalyticsSample {
  gameweekId: number;
  points: number;
  price: number | null;
}

export interface PlayerAnalyticsOptions {
  roleAverage?: number | null;
  role?: string | null;
}

export interface PerformanceScoreRow {
  player_id: number;
  gameweek_id: number;
  fantasy_points_breakdown: { total_points: number | null } | { total_points: number | null }[] | null;
}

export function aggregateCompletedGameweekScores(rows: PerformanceScoreRow[]): Map<string, number> {
  const totals = new Map<string, { points: number; performances: number; scoredPerformances: number }>();

  for (const row of rows) {
    const key = `${row.player_id}:${row.gameweek_id}`;
    const aggregate = totals.get(key) ?? { points: 0, performances: 0, scoredPerformances: 0 };
    aggregate.performances += 1;
    const breakdown = Array.isArray(row.fantasy_points_breakdown)
      ? row.fantasy_points_breakdown[0]
      : row.fantasy_points_breakdown;
    const points = Number(breakdown?.total_points);
    if (breakdown?.total_points !== null && breakdown?.total_points !== undefined && Number.isFinite(points)) {
      aggregate.points += points;
      aggregate.scoredPerformances += 1;
    }
    totals.set(key, aggregate);
  }

  return new Map(
    Array.from(totals.entries())
      .filter(([, aggregate]) => aggregate.performances === aggregate.scoredPerformances)
      .map(([key, aggregate]) => [key, aggregate.points]),
  );
}

export function buildPlayerAnalytics(
  samples: PlayerAnalyticsSample[],
  options?: PlayerAnalyticsOptions,
) {
  const orderedSamples = [...samples].sort((a, b) => a.gameweekId - b.gameweekId);
  const points = orderedSamples.map((sample) => sample.points);
  const averagePoints = points.length ? points.reduce((sum, value) => sum + value, 0) / points.length : 0;
  const latest = orderedSamples.at(-1);
  const latestPricedSample = [...orderedSamples].reverse().find((sample) => sample.price !== null);
  const previousPricedSample = latestPricedSample
    ? [...orderedSamples]
        .reverse()
        .find((sample) => sample.gameweekId < latestPricedSample.gameweekId && sample.price !== null)
    : undefined;
  const form = orderedSamples.slice(-5).map((sample) => sample.points);

  // Empirical 10th and 90th percentile scores from the available gameweek samples.
  let floor = 0;
  let ceiling = 0;
  let volatility = 'Medium';
  let consistencyRate = 0;

  if (points.length > 0) {
    const sortedPoints = [...points].sort((a, b) => a - b);
    const p10Index = Math.floor(sortedPoints.length * 0.1);
    const p90Index = Math.min(sortedPoints.length - 1, Math.floor(sortedPoints.length * 0.9));
    floor = Number(sortedPoints[p10Index].toFixed(1));
    ceiling = Number(sortedPoints[p90Index].toFixed(1));

    // Consistency rate: % of games where score is at least 85% of benchmark
    const benchmark = options?.roleAverage ?? averagePoints;
    const consistentGames = points.filter((p) => p >= benchmark * 0.85).length;
    consistencyRate = Number(((consistentGames / points.length) * 100).toFixed(0));

    // Volatility calculation (spread between ceiling and floor relative to average)
    const spread = ceiling - floor;
    if (spread > (averagePoints * 0.8) && spread > 12) {
      volatility = 'High';
    } else if (spread < (averagePoints * 0.4) || spread < 6) {
      volatility = 'Low';
    } else {
      volatility = 'Medium';
    }
  }

  // Historical form estimate: 50% last 3 gameweeks, 30% last 5, 20% all available gameweeks.
  let formEstimatePoints = averagePoints;
  if (form.length > 0) {
    const last3 = form.slice(-3);
    const avgLast3 = last3.reduce((sum, v) => sum + v, 0) / last3.length;
    const avgLast5 = form.reduce((sum, v) => sum + v, 0) / form.length;
    formEstimatePoints = avgLast3 * 0.5 + avgLast5 * 0.3 + averagePoints * 0.2;
  }

  // Role relative differential (+/- vs average for that position)
  const roleAverage = options?.roleAverage ?? null;
  const roleDelta = roleAverage !== null ? Number((averagePoints - roleAverage).toFixed(2)) : null;

  return {
    gameweeks: orderedSamples.length,
    averagePoints: Number(averagePoints.toFixed(2)),
    latestPoints: latest?.points ?? 0,
    latestPrice: latestPricedSample?.price ?? 0,
    priceChange: Number((
      (latestPricedSample?.price ?? 0) -
      (previousPricedSample?.price ?? latestPricedSample?.price ?? 0)
    ).toFixed(2)),
    form,
    formEstimatePoints: Number(formEstimatePoints.toFixed(2)),
    bestPoints: Math.max(0, ...points),
    floor,
    ceiling,
    volatility,
    consistencyRate,
    role: options?.role ?? null,
    roleAverage: roleAverage !== null ? Number(roleAverage.toFixed(2)) : null,
    roleDelta,
  };
}

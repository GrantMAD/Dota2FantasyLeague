import { aggregateCompletedGameweekScores, buildPlayerAnalytics } from './player-analytics';

describe('buildPlayerAnalytics', () => {
  it('computes floor, ceiling, volatility, a historical form estimate, and role delta', () => {
    const samples = [
      { gameweekId: 1, points: 15, price: 5.0 },
      { gameweekId: 2, points: 22, price: 5.2 },
      { gameweekId: 3, points: 18, price: 5.5 },
      { gameweekId: 4, points: 28, price: 5.8 },
      { gameweekId: 5, points: 35, price: 6.0 },
      { gameweekId: 6, points: 20, price: 6.2 },
    ];

    const result = buildPlayerAnalytics(samples, { role: 'Carry', roleAverage: 20.0 });

    expect(result.gameweeks).toBe(6);
    expect(result.averagePoints).toBe(23);
    expect(result.floor).toBeDefined();
    expect(result.ceiling).toBeDefined();
    expect(result.ceiling).toBeGreaterThanOrEqual(result.floor);
    expect(result.volatility).toBeDefined();
    expect(result.role).toBe('Carry');
    expect(result.roleAverage).toBe(20.0);
    expect(result.roleDelta).toBe(3.0); // 23 - 20
    expect(result.consistencyRate).toBeGreaterThan(0);
    expect(result.formEstimatePoints).toBe(25.81);
  });

  it('handles empty samples safely', () => {
    const result = buildPlayerAnalytics([]);
    expect(result.gameweeks).toBe(0);
    expect(result.averagePoints).toBe(0);
    expect(result.floor).toBe(0);
    expect(result.ceiling).toBe(0);
    expect(result.roleDelta).toBeNull();
  });
});

describe('aggregateCompletedGameweekScores', () => {
  it('sums match scores by player and gameweek and excludes any incomplete gameweek', () => {
    const scores = aggregateCompletedGameweekScores([
      { player_id: 1, gameweek_id: 10, fantasy_points_breakdown: { total_points: 12 } },
      { player_id: 1, gameweek_id: 10, fantasy_points_breakdown: [{ total_points: 8 }] },
      { player_id: 1, gameweek_id: 11, fantasy_points_breakdown: { total_points: 30 } },
      { player_id: 1, gameweek_id: 11, fantasy_points_breakdown: null },
      { player_id: 2, gameweek_id: 10, fantasy_points_breakdown: { total_points: 7 } },
    ]);

    expect(scores).toEqual(new Map([
      ['1:10', 20],
      ['2:10', 7],
    ]));
  });
});


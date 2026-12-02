import { buildPlayerRecommendations, type PlayerRecommendationCandidate } from './player-recommendations';

function candidate(
  id: number,
  ownership: number | null,
  points: number[],
): PlayerRecommendationCandidate {
  return {
    id,
    name: `Player ${id}`,
    in_game_name: null,
    primary_role: 'Carry',
    current_price: 8,
    ownership_percentage: ownership,
    gameweek_points: points.map((value, index) => ({ gameweek_id: index + 1, points: value })),
  };
}

describe('buildPlayerRecommendations', () => {
  it('uses observed ownership and gameweek scores, without generating projected points or confidence', () => {
    const recommendations = buildPlayerRecommendations([
      candidate(1, 4.5, [10, 12, 8, 11, 15, 14]),
      candidate(2, 45, [10, 15, 12, 18, 30, 22]),
      candidate(3, 45, [8, 8, 9, 10, 14, 16]),
      candidate(4, 45, [12, 12, 13, 12, 12, 13]),
      candidate(5, null, [50, 50, 50, 50, 50, 50]),
      candidate(6, 5, [20, 20]),
    ]);

    expect(recommendations.map((item) => [item.id, item.recommendation_type])).toEqual([
      [1, 'differential'],
      [2, 'high_ceiling'],
      [3, 'form_momentum'],
      [4, 'consistent_anchor'],
    ]);
    expect(recommendations[0]).toMatchObject({
      ownership_percentage: 4.5,
      recent_average_points: 13.3,
      recent_gameweeks: 3,
      reason: expect.stringContaining('4.5% ownership'),
    });
    expect(recommendations[1].reason).toContain('90th-percentile score');
    expect(recommendations[2].reason).toContain('improved');
    expect(recommendations[3].reason).toContain('Low historical score variation');
    expect(recommendations[0]).not.toHaveProperty('confidence');
    expect(recommendations[0]).not.toHaveProperty('projected_points');
  });

  it('does not recommend players without observed ownership or enough score history', () => {
    expect(buildPlayerRecommendations([
      candidate(1, null, [10, 20, 30]),
      candidate(2, 0, [10, 20]),
    ])).toEqual([]);
  });
});

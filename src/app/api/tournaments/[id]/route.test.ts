import { NextRequest } from 'next/server';
import { GET } from './route';

const mockSupabaseServer = jest.fn();

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: () => mockSupabaseServer(),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _route: string, handler: unknown) => handler,
}));

describe('GET /api/tournaments/[id]', () => {
  beforeEach(() => {
    mockSupabaseServer.mockReset();
  });

  it('paginates player stats so completed games beyond the 1000-row cap are not marked as processing', async () => {
    const records = Array.from({ length: 101 }, (_, index) => {
      const id = index + 1;
      return {
        id,
        series_id: id,
        gameweek_id: 1,
        team_a_id: 1,
        team_b_id: 2,
        match_number: 1,
        status: 'completed',
        scheduled_time: `2026-10-${String((index % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
        duration_minutes: 40,
        winner_team_id: 1,
      };
    });
    const stats = records.flatMap((match) => Array.from({ length: 10 }, (_, index) => ({
      match_id: match.id,
      player_id: match.id * 10 + index,
    })));
    const ranges: Array<[number, number]> = [];

    mockSupabaseServer.mockReturnValue({
      from: (table: string) => {
        const query: Record<string, jest.Mock> = {};
        const result = table === 'tournaments'
          ? {
            data: { id: 5, name: 'Test Tournament', tier: 'Tier 1' },
            error: null,
          }
          : table === 'tournament_series'
            ? {
              data: records.map((match) => ({
                id: match.series_id,
                series_number: match.series_id,
                best_of: 1,
                gameweek_id: match.gameweek_id,
                team_a_id: match.team_a_id,
                team_b_id: match.team_b_id,
              })),
              error: null,
            }
            : table === 'matches'
              ? { data: records, error: null }
              : table === 'professional_teams'
                ? { data: [], error: null }
                : { data: [], error: null };
        const returnThis = () => query;
        query.select = jest.fn(returnThis);
        query.eq = jest.fn(returnThis);
        query.in = jest.fn(returnThis);
        query.order = jest.fn(returnThis);
        query.range = jest.fn((from: number, to: number) => {
          ranges.push([from, to]);
          query.then = jest.fn((resolve: (value: unknown) => unknown) => Promise.resolve({
            data: stats.slice(from, to + 1),
            error: null,
          }).then(resolve));
          return query;
        });
        query.then = jest.fn((resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve));
        query.maybeSingle = jest.fn().mockResolvedValue(result);
        return query;
      },
    });

    const response = await GET(
      new NextRequest('http://localhost:3000/api/tournaments/5'),
      { params: Promise.resolve({ id: '5' }) },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
    expect(body.matches.find((match: { id: number }) => match.id === 101)).toMatchObject({
      player_ids: stats.filter((stat) => stat.match_id === 101).map((stat) => stat.player_id),
      has_player_stats: true,
    });
  });
});

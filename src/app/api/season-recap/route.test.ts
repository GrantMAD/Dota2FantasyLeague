import { NextRequest } from 'next/server';
import { GET } from './route';

const mockVerifyAuth = jest.fn();
const mockSupabaseServer = jest.fn();

jest.mock('@/lib/auth-utils', () => ({
  verifyAuth: (...args: unknown[]) => mockVerifyAuth(...args),
}));

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _path: string, handler: unknown) => handler,
}));

jest.mock('@/lib/season-recap-png', () => ({
  renderSeasonRecapPng: jest.fn(),
}));

function chainable(result: { data: unknown; error: null }) {
  const q: Record<string, unknown> = {};
  const self = () => q;
  for (const method of ['select', 'eq', 'in', 'is', 'not', 'order', 'limit', 'range']) {
    q[method] = jest.fn(self);
  }
  q.then = (resolve: (val: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return q;
}

describe('GET /api/season-recap', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyAuth.mockResolvedValue({ userId: 'user-1' });
  });

  it('derives topPlayer from lineups and player_performances with captain multiplier', async () => {
    const tables: Record<string, { data: unknown; error: null }> = {
      fantasy_seasons: {
        data: [
          {
            id: 10,
            season_id: 1,
            total_points: 180,
            global_rank: 2,
            triple_captain_gameweek_id: null,
            bench_boost_gameweek_id: null,
          },
        ],
        error: null,
      },
      seasons: {
        data: [
          {
            id: 1,
            name: 'Season 1',
            status: 'ended',
            start_date: '2026-10-13',
            end_date: '2026-12-20',
          },
        ],
        error: null,
      },
      gameweeks: {
        data: [{ id: 101, season_id: 1, gameweek_number: 1, status: 'closed' }],
        error: null,
      },
      fantasy_lineups: {
        data: [
          {
            id: 1,
            fantasy_season_id: 10,
            gameweek_id: 101,
            total_points: 180,
            carry_id: 1,
            mid_id: 2,
            offlane_id: null,
            support_id: null,
            hard_support_id: null,
            bench_1_id: null,
            bench_2_id: null,
            bench_3_id: null,
            captain_player_id: 1,
            vice_captain_player_id: 2,
          },
        ],
        error: null,
      },
      season_standings: { data: [], error: null },
      league_participants: { data: [], error: null },
      audit_log: { data: [], error: null },
      player_performances: {
        data: [
          {
            gameweek_id: 101,
            player_id: 1,
            fantasy_points_breakdown: { total_points: 60 },
          },
          {
            gameweek_id: 101,
            player_id: 2,
            fantasy_points_breakdown: { total_points: 60 },
          },
        ],
        error: null,
      },
      professional_players: {
        data: [
          { id: 1, name: 'Player One', in_game_name: 'Miracle-', primary_role: 'Carry' },
          { id: 2, name: 'Player Two', in_game_name: 'Topson', primary_role: 'Mid' },
        ],
        error: null,
      },
    };

    mockSupabaseServer.mockReturnValue({
      from: (table: string) => chainable(tables[table] ?? { data: [], error: null }),
    });

    const response = await GET(new NextRequest('https://example.test/api/season-recap'));
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.recaps).toHaveLength(1);
    expect(body.recaps[0].topPlayer).toEqual({
      name: 'Miracle-',
      points: 120,
    });
  });
});

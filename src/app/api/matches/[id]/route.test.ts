import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAuth } from '@/lib/auth-utils';

const mockSupabaseServer = jest.fn();

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _route: string, handler: unknown) => handler,
}));

jest.mock('@/lib/auth-utils', () => ({
  verifyAuth: jest.fn(),
}));

describe('GET /api/matches/[id]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 400 for invalid match id', async () => {
    const request = new NextRequest('http://localhost:3000/api/matches/invalid');
    const response = await GET(request, { params: Promise.resolve({ id: 'invalid' }) });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe('Invalid match ID.');
  });

  it('returns 404 when match is not found', async () => {
    mockSupabaseServer.mockReturnValue({
      from: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      })),
    });

    const request = new NextRequest('http://localhost:3000/api/matches/999');
    const response = await GET(request, { params: Promise.resolve({ id: '999' }) });
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error).toBe('Match not found.');
  });

  it('returns match details with player stats and fantasy breakdown', async () => {
    const matchRecord = {
      id: 101,
      status: 'completed',
      scheduled_time: '2026-10-15T10:00:00Z',
      duration_minutes: 42,
      match_number: 3,
      gameweek_id: 2,
      series_id: 10,
      team_a_id: 1,
      team_b_id: 2,
      winner_team_id: 1,
    };

    let matchesLookupCount = 0;
    mockSupabaseServer.mockReturnValue({
      from: jest.fn((table: string) => {
        const query: Record<string, unknown> = {};
        const returnThis = () => query;
        query.select = jest.fn(returnThis);
        query.eq = jest.fn(returnThis);
        query.in = jest.fn(returnThis);
        query.order = jest.fn(returnThis);
        query.limit = jest.fn(returnThis);

        if (table === 'matches') {
          if (matchesLookupCount++ === 0) {
            query.maybeSingle = jest.fn().mockResolvedValue({ data: matchRecord, error: null });
          } else {
            query.then = (resolve: (val: unknown) => unknown) => resolve({
              data: [
                { id: 99, status: 'completed', scheduled_time: '2026-10-15T08:00:00Z', duration_minutes: 40, match_number: 1, gameweek_id: 2, team_a_id: 1, team_b_id: 2, winner_team_id: 1 },
                { id: 100, status: 'completed', scheduled_time: '2026-10-15T09:00:00Z', duration_minutes: 41, match_number: 2, gameweek_id: 2, team_a_id: 1, team_b_id: 2, winner_team_id: 2 },
                { id: 101, status: 'completed', scheduled_time: '2026-10-15T10:00:00Z', duration_minutes: 42, match_number: 3, gameweek_id: 2, team_a_id: 1, team_b_id: 2, winner_team_id: 1 },
                { id: 102, status: 'completed', scheduled_time: '2026-10-15T11:00:00Z', duration_minutes: 42, match_number: 4, gameweek_id: 2, team_a_id: 3, team_b_id: 4, winner_team_id: 3 },
                { id: 103, status: 'completed', scheduled_time: '2026-10-16T08:00:00Z', duration_minutes: 42, match_number: 1, gameweek_id: 3, team_a_id: 1, team_b_id: 2, winner_team_id: 1 },
              ],
              error: null,
            });
          }
        } else if (table === 'professional_teams') {
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({
              data: [
                { id: 1, name: 'Team Liquid', slug: 'team-liquid', logo_url: null, region: 'WEU' },
                { id: 2, name: 'Gaimin Gladiators', slug: 'gaimin-gladiators', logo_url: null, region: 'WEU' },
              ],
              error: null,
            });
        } else if (table === 'tournament_series') {
          query.maybeSingle = jest.fn().mockResolvedValue({
            data: { id: 10, tournament_id: 5, best_of: 3, series_number: 1 },
            error: null,
          });
        } else if (table === 'tournaments') {
          query.maybeSingle = jest.fn().mockResolvedValue({
            data: { id: 5, name: 'The International', slug: 'ti', tier: 'Tier 1' },
            error: null,
          });
        } else if (table === 'gameweeks') {
          query.maybeSingle = jest.fn().mockResolvedValue({
            data: { id: 2, gameweek_number: 2, status: 'completed', season_id: 3 },
            error: null,
          });
        } else if (table === 'match_player_stats') {
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({
              data: [
                {
                  id: 2,
                  match_id: 99,
                  player_id: 10,
                  team_id: 1,
                  hero_name: 'Pudge',
                  kills: 12,
                  deaths: 1,
                  assists: 10,
                  gold_per_minute: 700,
                  hero_damage: 40000,
                  professional_players: { id: 10, name: 'Boxi', in_game_name: 'Boxi', primary_role: 'Support' },
                },
                {
                  id: 1,
                  match_id: 101,
                  player_id: 10,
                  team_id: 1,
                  hero_name: 'Pudge',
                  kills: 10,
                  deaths: 2,
                  assists: 15,
                  gold_per_minute: 600,
                  experience_per_minute: 700,
                  hero_damage: 25000,
                  wards_placed: 4,
                  healing: 1000,
                  professional_players: { id: 10, name: 'Boxi', in_game_name: 'Boxi', primary_role: 'Support' },
                },
              ],
              error: null,
            });
        } else if (table === 'player_performances') {
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({
              data: [
                {
                  id: 50,
                  match_id: 99,
                  player_id: 10,
                  fantasy_points_breakdown: {
                    total_points: 21.5,
                    combat_points: 10,
                    economy_points: 5,
                    objective_points: 2,
                    teamfight_points: 3,
                    win_points: 1.5,
                  },
                },
                {
                  id: 51,
                  match_id: 101,
                  player_id: 10,
                  fantasy_points_breakdown: {
                    total_points: 38.5,
                    combat_points: 15.0,
                    economy_points: 8.0,
                    objective_points: 5.5,
                    teamfight_points: 6.0,
                    win_points: 4.0,
                  },
                },
              ],
              error: null,
            });
        } else if (table === 'match_player_substitutions') {
          query.then = (resolve: (val: unknown) => unknown) => resolve({ data: [], error: null });
        } else {
          query.maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
          query.then = (resolve: (val: unknown) => unknown) => resolve({ data: [], error: null });
        }

        return query;
      }),
    });

    const request = new NextRequest('http://localhost:3000/api/matches/101');
    const response = await GET(request, { params: Promise.resolve({ id: '101' }) });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.match).toBeDefined();
    expect(body.match.id).toBe(101);
    expect(body.match.radiant_team.name).toBe('Team Liquid');
    expect(body.playerStats).toHaveLength(1);
    expect(body.playerStats[0].hero_name).toBe('Pudge');
    expect(body.fantasyBreakdown).toHaveLength(1);
    expect(body.fantasyBreakdown[0].total_points).toBe(38.5);
    expect(body.fantasyBreakdown[0].combat_points).toBe(15.0);
    expect(body.seriesScore).toEqual({
      radiantWins: 2,
      direWins: 1,
      clinchedTeamId: 1,
    });
    expect(body.match.match_number).toBe(3);
    expect(body.seriesGames).toHaveLength(3);
    expect(body.seriesGames.map((game: { id: number }) => game.id)).toEqual([99, 100, 101]);
    expect(body.seriesGames[0]).toMatchObject({
      id: 99,
      match_number: 1,
      scheduled_at: '2026-10-15T08:00:00Z',
      duration_seconds: 2400,
    });
    expect(body.seriesGames[0].playerStats[0].kills).toBe(12);
    expect(body.seriesGames[2].fantasyBreakdown[0].total_points).toBe(38.5);
  });

  it('returns triple-captain state for the authenticated match gameweek', async () => {
    const matchRecord = {
      id: 101,
      status: 'completed',
      scheduled_time: '2026-10-15T10:00:00Z',
      duration_minutes: 42,
      gameweek_id: 2,
      series_id: 10,
      team_a_id: 1,
      team_b_id: 2,
      winner_team_id: 1,
    };
    let matchesLookupCount = 0;
    let squadMembersEq: jest.Mock | null = null;
    jest.mocked(verifyAuth).mockResolvedValue({ userId: 'manager-1' } as Awaited<ReturnType<typeof verifyAuth>>);
    mockSupabaseServer.mockReturnValue({
      from: jest.fn((table: string) => {
        const query: Record<string, unknown> = {};
        const returnThis = () => query;
        query.select = jest.fn(returnThis);
        query.eq = jest.fn(returnThis);
        query.in = jest.fn(returnThis);
        query.order = jest.fn(returnThis);
        query.limit = jest.fn(returnThis);

        if (table === 'matches') {
          if (matchesLookupCount++ === 0) {
            query.maybeSingle = jest.fn().mockResolvedValue({ data: matchRecord, error: null });
          } else {
            query.then = (resolve: (val: unknown) => unknown) =>
              resolve({ data: [{ id: 101, status: 'completed', scheduled_time: '2026-10-15T10:00:00Z', winner_team_id: 1 }], error: null });
          }
        } else if (table === 'professional_teams') {
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({ data: [{ id: 1, name: 'Radiant Team' }, { id: 2, name: 'Dire Team' }], error: null });
        } else if (table === 'tournament_series') {
          query.maybeSingle = jest.fn().mockResolvedValue({
            data: { id: 10, tournament_id: null, best_of: 3, series_number: 1 },
            error: null,
          });
        } else if (table === 'gameweeks') {
          query.maybeSingle = jest.fn().mockResolvedValue({
            data: { id: 2, gameweek_number: 2, status: 'completed', season_id: 3 },
            error: null,
          });
        } else if (table === 'fantasy_seasons') {
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({ data: [{ id: 15, triple_captain_gameweek_id: 2 }], error: null });
        } else if (table === 'fantasy_lineups') {
          query.maybeSingle = jest.fn().mockResolvedValue({
            data: {
              carry_id: 10,
              mid_id: null,
              offlane_id: null,
              support_id: null,
              hard_support_id: null,
              bench_1_id: null,
              bench_2_id: null,
              bench_3_id: null,
              captain_player_id: 10,
              vice_captain_player_id: null,
            },
            error: null,
          });
        } else if (table === 'fantasy_squads') {
          query.maybeSingle = jest.fn().mockResolvedValue({
            data: { id: 25 },
            error: null,
          });
        } else if (table === 'fantasy_squad_members') {
          squadMembersEq = query.eq as jest.Mock;
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({ data: [{ player_id: 10 }], error: null });
        } else if (table === 'professional_players') {
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({
              data: [{ id: 10, data_provider_id: '847565596' }],
              error: null,
            });
        } else if (table === 'match_player_stats') {
          query.then = (resolve: (val: unknown) => unknown) =>
            resolve({
              data: [{
                id: 50,
                player_id: 20,
                team_id: 1,
                kills: 1,
                deaths: 0,
                assists: 2,
                professional_players: {
                  id: 20,
                  name: 'rue',
                  in_game_name: 'rue',
                  data_provider_id: '76561198807831324',
                },
              }],
              error: null,
            });
        } else {
          query.then = (resolve: (val: unknown) => unknown) => resolve({ data: [], error: null });
          query.maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
        }
        return query;
      }),
    });

    const request = new NextRequest('http://localhost:3000/api/matches/101', {
      headers: { authorization: 'Bearer test-token' },
    });
    const response = await GET(request, { params: Promise.resolve({ id: '101' }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.userFantasyImpact.tripleCaptainActive).toBe(true);
    expect(body.userFantasyImpact.lineupDetails[0]).toMatchObject({
      playerId: 20,
      isCaptain: true,
    });
    expect(body.userFantasyImpact.userOwnedPlayerIds).toEqual([10, 20]);
    expect(squadMembersEq).toHaveBeenCalledWith('squad_id', 25);
  });
});

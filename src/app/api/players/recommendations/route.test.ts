import { NextRequest } from 'next/server';
import { GET } from './route';

const mockVerifyAuth = jest.fn();
const mockCanUsePremiumFeature = jest.fn();
const mockSupabaseServer = jest.fn();

jest.mock('@/lib/auth-utils', () => ({
  verifyAuth: (...args: unknown[]) => mockVerifyAuth(...args),
}));

jest.mock('@/lib/premium', () => ({
  canUsePremiumFeature: (...args: unknown[]) => mockCanUsePremiumFeature(...args),
}));

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _route: string, handler: unknown) => handler,
}));

interface MockQuery {
  select: jest.Mock;
  eq: jest.Mock;
  in: jest.Mock;
  not: jest.Mock;
  order: jest.Mock;
  limit: jest.Mock;
  maybeSingle: jest.Mock;
  then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise<unknown>;
}

function makeQuery(data: unknown, error: unknown = null): MockQuery {
  const query = {} as MockQuery;
  query.select = jest.fn().mockReturnValue(query);
  query.eq = jest.fn().mockReturnValue(query);
  query.in = jest.fn().mockReturnValue(query);
  query.not = jest.fn().mockReturnValue(query);
  query.order = jest.fn().mockReturnValue(query);
  query.limit = jest.fn().mockReturnValue(query);
  query.maybeSingle = jest.fn().mockResolvedValue({ data, error });
  query.then = (resolve, reject) => Promise.resolve({ data, error }).then(resolve, reject);
  return query;
}

function makePlayer(id: number, currentPrice: number) {
  return {
    id,
    name: `Player ${id}`,
    in_game_name: null,
    primary_role: 'Carry',
    current_price: currentPrice,
    availability_status: 'available',
  };
}

function makeScores(playerId: number, points: number[]) {
  return points.map((total_points, index) => ({
    player_id: playerId,
    gameweek_id: index + 1,
    fantasy_points_breakdown: { total_points },
  }));
}

function configureRoute(options?: { ownershipRows?: unknown[]; priceError?: unknown }) {
  const profileQuery = makeQuery({ is_premium: true, subscription_tier: 'premium' });
  const gameweeksQuery = makeQuery(Array.from({ length: 6 }, (_, index) => ({ id: index + 1 })));
  const playerQuery = makeQuery([
    makePlayer(1, 6),
    makePlayer(2, 8),
    makePlayer(3, 5),
    makePlayer(4, 7),
    makePlayer(5, 6),
  ]);
  const priceQuery = makeQuery(options?.ownershipRows ?? [
    { player_id: 1, gameweek_id: 6, ownership_percentage: 4.5 },
    { player_id: 2, gameweek_id: 6, ownership_percentage: 45 },
    { player_id: 3, gameweek_id: 6, ownership_percentage: 45 },
    { player_id: 4, gameweek_id: 6, ownership_percentage: 45 },
  ], options?.priceError);
  const performanceQuery = makeQuery([
    ...makeScores(1, [10, 12, 8, 11, 15, 14]),
    ...makeScores(2, [10, 15, 12, 18, 30, 22]),
    ...makeScores(3, [8, 8, 9, 10, 14, 16]),
    ...makeScores(4, [12, 12, 13, 12, 12, 13]),
    ...makeScores(5, [50, 50, 50, 50, 50, 50]),
  ]);
  const from = jest.fn((table: string) => {
    if (table === 'users') return profileQuery;
    if (table === 'gameweeks') return gameweeksQuery;
    if (table === 'professional_players') return playerQuery;
    if (table === 'player_prices') return priceQuery;
    if (table === 'player_performances') return performanceQuery;
    throw new Error(`Unexpected table: ${table}`);
  });
  mockSupabaseServer.mockReturnValue({ from });
  return { from, priceQuery };
}

describe('GET /api/players/recommendations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyAuth.mockResolvedValue({ userId: 'user-1' });
    mockCanUsePremiumFeature.mockReturnValue(true);
  });

  it('returns recommendations grounded in recorded ownership and completed-gameweek scores', async () => {
    const queries = configureRoute();

    const response = await GET(new NextRequest('http://localhost:3000/api/players/recommendations'));

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.recommendations.map((item: { id: number; recommendation_type: string }) => [
      item.id,
      item.recommendation_type,
    ])).toEqual([
      [1, 'differential'],
      [2, 'high_ceiling'],
      [3, 'form_momentum'],
      [4, 'consistent_anchor'],
    ]);
    expect(data.recommendations[0]).toMatchObject({
      ownership_percentage: 4.5,
      recent_average_points: 13.3,
      recent_gameweeks: 3,
    });
    expect(data.recommendations[0]).not.toHaveProperty('confidence');
    expect(data.recommendations[0]).not.toHaveProperty('projected_points');
    expect(queries.priceQuery.in).toHaveBeenNthCalledWith(2, 'gameweek_id', [1, 2, 3, 4, 5, 6]);
  });

  it('does not synthesize ownership for players without a price record', async () => {
    configureRoute({ ownershipRows: [] });

    const response = await GET(new NextRequest('http://localhost:3000/api/players/recommendations'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ recommendations: [] });
  });

  it('returns an explicit failure when ownership history cannot be loaded', async () => {
    configureRoute({ priceError: { message: 'database unavailable' } });

    const response = await GET(new NextRequest('http://localhost:3000/api/players/recommendations'));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Failed to load player recommendations.' });
  });

  it('requires Premium access', async () => {
    mockCanUsePremiumFeature.mockReturnValue(false);
    const profileQuery = makeQuery({ is_premium: false, subscription_tier: null });
    mockSupabaseServer.mockReturnValue({ from: jest.fn(() => profileQuery) });

    const response = await GET(new NextRequest('http://localhost:3000/api/players/recommendations'));

    expect(response.status).toBe(403);
  });
});

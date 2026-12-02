import { NextRequest } from 'next/server';
import { GET } from './route';

const mockVerifyAuth = jest.fn();
const mockSupabaseServer = jest.fn();
const mockCanUsePremiumFeature = jest.fn();

jest.mock('@/lib/auth-utils', () => ({
  verifyAuth: (...args: unknown[]) => mockVerifyAuth(...args),
}));

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _route: string, handler: unknown) => handler,
}));

jest.mock('@/lib/premium', () => ({
  canUsePremiumFeature: (...args: unknown[]) => mockCanUsePremiumFeature(...args),
}));

interface MockQuery {
  select: jest.Mock;
  eq: jest.Mock;
  in: jest.Mock;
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
  query.order = jest.fn().mockReturnValue(query);
  query.limit = jest.fn().mockReturnValue(query);
  query.maybeSingle = jest.fn().mockResolvedValue({ data, error });
  query.then = (resolve, reject) => Promise.resolve({ data, error }).then(resolve, reject);
  return query;
}

const ownPerformances = [
  { id: 1, gameweek_id: 99, fantasy_points_breakdown: { total_points: 10 } },
  { id: 2, gameweek_id: 99, fantasy_points_breakdown: [{ total_points: 12 }] },
  { id: 3, gameweek_id: 100, fantasy_points_breakdown: { total_points: 30 } },
  { id: 4, gameweek_id: 98, fantasy_points_breakdown: null },
];
const rolePerformances = [
  { player_id: 42, gameweek_id: 99, fantasy_points_breakdown: { total_points: 10 } },
  { player_id: 42, gameweek_id: 99, fantasy_points_breakdown: { total_points: 12 } },
  { player_id: 7, gameweek_id: 99, fantasy_points_breakdown: { total_points: 16 } },
  { player_id: 42, gameweek_id: 100, fantasy_points_breakdown: { total_points: 30 } },
  { player_id: 7, gameweek_id: 100, fantasy_points_breakdown: { total_points: 10 } },
];

function configureSupabase(options?: {
  performanceError?: unknown;
  priceError?: unknown;
  roleError?: unknown;
  gameweekError?: unknown;
  gameweeks?: Array<{ id: number }>;
}) {
  const profileQuery = makeQuery({ is_premium: true, subscription_tier: 'pro' });
  const gameweeksQuery = makeQuery(options?.gameweeks ?? [{ id: 100 }, { id: 99 }, { id: 98 }], options?.gameweekError);
  const playerQuery = makeQuery({ primary_role: 'Carry' });
  const ownPerformanceQuery = makeQuery(ownPerformances, options?.performanceError);
  const rolePerformanceQuery = makeQuery(rolePerformances, options?.roleError);
  const pricesQuery = makeQuery([
    { gameweek_id: 99, price: 6 },
    { gameweek_id: 100, price: 6.5 },
  ], options?.priceError);
  let performanceQueryIndex = 0;
  const from = jest.fn((table: string) => {
    if (table === 'users') return profileQuery;
    if (table === 'gameweeks') return gameweeksQuery;
    if (table === 'professional_players') return playerQuery;
    if (table === 'player_performances') {
      performanceQueryIndex += 1;
      return performanceQueryIndex === 1 ? ownPerformanceQuery : rolePerformanceQuery;
    }
    if (table === 'player_prices') return pricesQuery;
    throw new Error(`Unexpected table: ${table}`);
  });
  mockSupabaseServer.mockReturnValue({ from });
  return { from, gameweeksQuery, ownPerformanceQuery, rolePerformanceQuery, pricesQuery };
}

function request(playerId = '42') {
  return new NextRequest(`http://localhost:3000/api/players/${playerId}/analytics`);
}

describe('GET /api/players/:id/analytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyAuth.mockResolvedValue({ userId: 'user-1', email: 'test@example.test' });
    mockCanUsePremiumFeature.mockReturnValue(true);
  });

  it('uses the latest completed gameweeks, sums match scores, excludes incomplete gameweeks, and calculates role delta', async () => {
    const queries = configureSupabase();

    const response = await GET(request(), { params: Promise.resolve({ id: '42' }) });

    expect(response.status).toBe(200);
    const { analytics } = await response.json();
    expect(queries.gameweeksQuery.in).toHaveBeenCalledWith('status', ['closed', 'locked']);
    expect(queries.gameweeksQuery.order).toHaveBeenCalledWith('id', { ascending: false });
    expect(queries.gameweeksQuery.limit).toHaveBeenCalledWith(50);
    expect(queries.ownPerformanceQuery.in).toHaveBeenCalledWith('gameweek_id', [100, 99, 98]);
    expect(queries.rolePerformanceQuery.eq).toHaveBeenCalledWith('professional_players.primary_role', 'Carry');
    expect(analytics).toMatchObject({
      gameweeks: 2,
      form: [22, 30],
      latestPoints: 30,
      latestPrice: 6.5,
      priceChange: 0.5,
      role: 'Carry',
      roleAverage: 19.5,
      roleDelta: 6.5,
    });
  });

  it('returns an empty analytics result if there are no completed gameweeks', async () => {
    const queries = configureSupabase({ gameweeks: [] });

    const response = await GET(request(), { params: Promise.resolve({ id: '42' }) });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      analytics: { gameweeks: 0, form: [], roleAverage: null },
    });
    expect(queries.ownPerformanceQuery.in).not.toHaveBeenCalled();
  });

  it('rejects invalid player IDs before querying player data', async () => {
    configureSupabase();

    const response = await GET(request('not-a-player'), { params: Promise.resolve({ id: 'not-a-player' }) });

    expect(response.status).toBe(400);
  });

  it('returns 403 when the user does not have Premium access', async () => {
    mockCanUsePremiumFeature.mockReturnValue(false);
    const profileQuery = makeQuery({ is_premium: false, subscription_tier: null });
    mockSupabaseServer.mockReturnValue({ from: jest.fn(() => profileQuery) });

    const response = await GET(request(), { params: Promise.resolve({ id: '42' }) });

    expect(response.status).toBe(403);
  });

  it.each([
    ['gameweeks', { gameweekError: { message: 'gameweek read failed' } }],
    ['player performances', { performanceError: { message: 'performance read failed' } }],
    ['role benchmark', { roleError: { message: 'role read failed' } }],
    ['prices', { priceError: { message: 'price read failed' } }],
  ])('returns an explicit failure when %s cannot be loaded', async (_label, options) => {
    configureSupabase(options);

    const response = await GET(request(), { params: Promise.resolve({ id: '42' }) });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Failed to load player analytics.' });
  });
});

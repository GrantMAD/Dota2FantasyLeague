import { NextRequest } from 'next/server';
import { POST } from './route';
import { DELETE, PUT } from './[id]/route';

const mockSupabaseServer = jest.fn();
const mockVerifyAdminAuth = jest.fn();

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/auth-utils', () => ({
  verifyAdminAuth: (...args: unknown[]) => mockVerifyAdminAuth(...args),
  createErrorResponse: (error: Error) => Response.json({ error: error.message }, { status: 500 }),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _route: string, handler: unknown) => handler,
}));

type QueryResult = {
  data: unknown;
  error: { message: string } | null;
};

function createMutationClient(
  calls: Array<{ table: string; operation: string; payload?: unknown }>,
) {
  const teamResult = { data: { id: 7 }, error: null };
  const playerResult = { data: [{ id: 42 }], error: null };

  return {
    from: (table: string) => {
      const query: Record<string, jest.Mock> = {};
      const returnThis = () => query;
      query.select = jest.fn(returnThis);
      query.eq = jest.fn(returnThis);
      query.limit = jest.fn(returnThis);
      query.insert = jest.fn((payload: unknown) => {
        calls.push({ table, operation: 'insert', payload });
        return query;
      });
      query.update = jest.fn((payload: unknown) => {
        calls.push({ table, operation: 'update', payload });
        return query;
      });
      query.delete = jest.fn(() => {
        calls.push({ table, operation: 'delete' });
        return query;
      });
      query.maybeSingle = jest.fn(() => Promise.resolve(
        table === 'professional_teams' ? teamResult : playerResult,
      ));
      query.then = jest.fn((resolve: (value: QueryResult) => unknown) => Promise.resolve(
        table === 'professional_teams' ? teamResult : playerResult,
      ).then(resolve));
      return query;
    },
  };
}

describe('admin player mutations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyAdminAuth.mockResolvedValue('admin-1');
  });

  it('creates a player with a resolved team and generated slug', async () => {
    const calls: Array<{ table: string; operation: string; payload?: unknown }> = [];
    mockSupabaseServer.mockReturnValue(createMutationClient(calls));

    const response = await POST(new NextRequest('http://localhost:3000/api/players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Player',
        in_game_name: 'Test Player',
        team_name: 'Team Liquid',
        primary_role: 'Carry',
        current_price: 9.5,
      }),
    }));

    expect(response.status).toBe(201);
    const insert = calls.find((call) => call.operation === 'insert');
    expect(insert?.payload).toEqual([expect.objectContaining({
      name: 'Test Player',
      team_id: 7,
      primary_role: 'Carry',
      current_price: 9.5,
      slug: expect.stringMatching(/^admin-\d+-test-player$/),
    })]);
    expect(insert?.payload).not.toEqual([expect.objectContaining({ team_name: 'Team Liquid' })]);
  });

  it('updates a player with a resolved team', async () => {
    const calls: Array<{ table: string; operation: string; payload?: unknown }> = [];
    mockSupabaseServer.mockReturnValue(createMutationClient(calls));

    const response = await PUT(
      new NextRequest('http://localhost:3000/api/players/42', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Updated Player',
          in_game_name: 'Updated Player',
          team_name: 'Team Liquid',
          primary_role: 'Hard Support',
          current_price: 8,
        }),
      }),
      { params: Promise.resolve({ id: '42' }) },
    );

    expect(response.status).toBe(200);
    expect(calls.find((call) => call.operation === 'update')?.payload).toEqual({
      name: 'Updated Player',
      in_game_name: 'Updated Player',
      primary_role: 'Hard Support',
      current_price: 8,
      team_id: 7,
    });
  });

  it('deletes a player through the admin mutation route', async () => {
    const calls: Array<{ table: string; operation: string; payload?: unknown }> = [];
    mockSupabaseServer.mockReturnValue(createMutationClient(calls));

    const response = await DELETE(
      new NextRequest('http://localhost:3000/api/players/42', { method: 'DELETE' }),
      { params: Promise.resolve({ id: '42' }) },
    );

    expect(response.status).toBe(200);
    expect(calls).toContainEqual({ table: 'professional_players', operation: 'delete' });
  });

  it('rejects invalid player names and roles before mutating the database', async () => {
    const calls: Array<{ table: string; operation: string; payload?: unknown }> = [];
    mockSupabaseServer.mockReturnValue(createMutationClient(calls));

    const missingNameResponse = await POST(new NextRequest('http://localhost:3000/api/players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: ' ',
        team_name: 'Team Liquid',
        primary_role: 'Carry',
      }),
    }));
    const invalidRoleResponse = await POST(new NextRequest('http://localhost:3000/api/players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Player',
        team_name: 'Team Liquid',
        primary_role: 'Invalid',
      }),
    }));

    expect(missingNameResponse.status).toBe(400);
    expect(invalidRoleResponse.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

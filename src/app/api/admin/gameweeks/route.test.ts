import { NextRequest } from 'next/server';
import { POST } from './route';

const mockVerifyAdminAuth = jest.fn();
const mockLogAuditAction = jest.fn();
const mockSupabaseServer = jest.fn();

jest.mock('@/lib/auth-utils', () => ({
  verifyAdminAuth: (...args: unknown[]) => mockVerifyAdminAuth(...args),
  createErrorResponse: (err: Error) =>
    new Response(JSON.stringify({ error: err.message }), { status: 500 }),
}));

jest.mock('@/lib/audit-logger', () => ({
  logAuditAction: (...args: unknown[]) => mockLogAuditAction(...args),
}));

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _path: string, handler: unknown) => handler,
}));

describe('POST /api/admin/gameweeks', () => {
  const mockInsertSelect = jest.fn();
  const mockInsert = jest.fn(() => ({ select: mockInsertSelect }));
  const mockSeasonMaybeSingle = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyAdminAuth.mockResolvedValue('admin-1');
    mockLogAuditAction.mockResolvedValue(undefined);
    mockSeasonMaybeSingle.mockResolvedValue({ data: { id: 2 }, error: null });
    mockSupabaseServer.mockReturnValue({
      from: (table: string) => {
        if (table === 'seasons') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: mockSeasonMaybeSingle }),
            }),
          };
        }
        return { insert: mockInsert };
      },
    });
  });

  it('creates gameweeks including break weeks and writes an audit entry', async () => {
    mockInsertSelect.mockResolvedValue({
      data: [
        {
          id: 21,
          season_id: 2,
          gameweek_number: 1,
          start_date: '2027-01-12T00:00:00.000Z',
          end_date: '2027-01-18T23:59:59.000Z',
          deadline: '2027-01-12T00:00:00.000Z',
          status: 'upcoming',
          is_international_break: true,
        },
      ],
      error: null,
    });

    const request = new NextRequest('https://example.test/api/admin/gameweeks', {
      method: 'POST',
      body: JSON.stringify({
        season_id: 2,
        gameweeks: [
          {
            gameweek_number: 1,
            start_date: '2027-01-12T00:00:00.000Z',
            end_date: '2027-01-18T23:59:59.000Z',
            deadline: '2027-01-12T00:00:00.000Z',
            is_international_break: true,
          },
        ],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
    expect(mockInsert).toHaveBeenCalledWith([
      expect.objectContaining({
        season_id: 2,
        gameweek_number: 1,
        status: 'upcoming',
        is_international_break: true,
      }),
    ]);
    expect(mockLogAuditAction).toHaveBeenCalledWith(
      expect.objectContaining({ tableName: 'gameweeks', recordId: 2, action: 'INSERT' }),
    );
  });

  it('rejects duplicate gameweek numbers in the same request', async () => {
    const request = new NextRequest('https://example.test/api/admin/gameweeks', {
      method: 'POST',
      body: JSON.stringify({
        season_id: 2,
        gameweeks: [
          { gameweek_number: 1, start_date: '2027-01-12T00:00:00Z', end_date: '2027-01-18T23:59:59Z' },
          { gameweek_number: 1, start_date: '2027-01-19T00:00:00Z', end_date: '2027-01-25T23:59:59Z' },
        ],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('rejects end_date before start_date', async () => {
    const request = new NextRequest('https://example.test/api/admin/gameweeks', {
      method: 'POST',
      body: JSON.stringify({
        season_id: 2,
        gameweeks: [
          { gameweek_number: 1, start_date: '2027-01-20T00:00:00Z', end_date: '2027-01-18T00:00:00Z' },
        ],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });
});

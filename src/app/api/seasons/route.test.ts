import { NextRequest } from 'next/server';
import { POST } from './route';

const mockVerifyAdminAuth = jest.fn();
const mockSupabaseServer = jest.fn();
const mockInsert = jest.fn();
const mockSelect = jest.fn();

jest.mock('@/lib/auth-utils', () => ({
  verifyAdminAuth: (...args: unknown[]) => mockVerifyAdminAuth(...args),
  createErrorResponse: (err: Error) =>
    new Response(JSON.stringify({ error: err.message }), { status: 500 }),
}));

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _path: string, handler: unknown) => handler,
}));

describe('POST /api/seasons', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyAdminAuth.mockResolvedValue('admin-1');
    mockInsert.mockReturnValue({ select: mockSelect });
    mockSupabaseServer.mockReturnValue({
      from: () => ({ insert: mockInsert }),
    });
  });

  it('auto-generates a lowercase slug and trims the name when slug is omitted', async () => {
    mockSelect.mockResolvedValue({
      data: [{ id: 2, name: 'DPC Season 2027', slug: 'dpc-season-2027' }],
      error: null,
    });

    const request = new NextRequest('https://example.test/api/seasons', {
      method: 'POST',
      body: JSON.stringify({
        name: '  DPC Season 2027  ',
        status: 'planning',
        start_date: '2027-01-12',
        end_date: '2027-06-30',
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
    expect(mockInsert).toHaveBeenCalledWith([
      expect.objectContaining({
        name: 'DPC Season 2027',
        slug: 'dpc-season-2027',
        status: 'planning',
      }),
    ]);
  });

  it('rejects disallowed season fields', async () => {
    const request = new NextRequest('https://example.test/api/seasons', {
      method: 'POST',
      body: JSON.stringify({ name: 'Season 2', unexpected_field: true }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });
});

import { NextRequest } from 'next/server';
import { PUT } from './route';

const mockVerifyAdminAuth = jest.fn();
const mockLogAuditAction = jest.fn();
const mockDeliverPushNotifications = jest.fn();
const mockSupabaseServer = jest.fn();

jest.mock('@/lib/auth-utils', () => ({
  verifyAdminAuth: (...args: unknown[]) => mockVerifyAdminAuth(...args),
  createErrorResponse: (err: Error) =>
    new Response(JSON.stringify({ error: err.message }), { status: 500 }),
}));

jest.mock('@/lib/audit-logger', () => ({
  logAuditAction: (...args: unknown[]) => mockLogAuditAction(...args),
}));

jest.mock('@/lib/push-notifications', () => ({
  deliverPushNotifications: (...args: unknown[]) => mockDeliverPushNotifications(...args),
}));

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: (...args: unknown[]) => mockSupabaseServer(...args),
}));

jest.mock('@/lib/api-telemetry', () => ({
  withApiTelemetry: (_method: string, _path: string, handler: unknown) => handler,
}));

describe('PUT /api/admin/settings season_ended notifications', () => {
  const mockNotificationInsert = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyAdminAuth.mockResolvedValue('admin-1');
    mockLogAuditAction.mockResolvedValue(undefined);
    mockDeliverPushNotifications.mockResolvedValue({ accepted: 2, errors: [] });
    mockNotificationInsert.mockResolvedValue({ error: null });
  });

  function setupSupabase(oldStatus: string, newStatus: string) {
    mockSupabaseServer.mockReturnValue({
      from: (table: string) => {
        if (table === 'seasons') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { status: oldStatus }, error: null }),
              }),
            }),
            update: () => ({
              eq: () => ({
                select: () => ({
                  single: () => Promise.resolve({
                    data: { id: 1, name: 'Season 1', status: newStatus },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'fantasy_seasons') {
          return {
            select: () => ({
              eq: () => Promise.resolve({
                data: [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u1' }],
                error: null,
              }),
            }),
          };
        }
        if (table === 'user_notifications') {
          return { insert: mockNotificationInsert };
        }
        return {};
      },
    });
  }

  it('sends deduplicated in-app and push notifications when transitioning to ended', async () => {
    setupSupabase('active', 'ended');

    const request = new NextRequest('https://example.test/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ type: 'season', id: 1, status: 'ended' }),
    });

    const response = await PUT(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.notificationsSent).toBe(2);
    expect(mockNotificationInsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ user_id: 'u1', type: 'season_ended' }),
        expect.objectContaining({ user_id: 'u2', type: 'season_ended' }),
      ]),
    );
    expect(mockDeliverPushNotifications).toHaveBeenCalledTimes(1);
  });

  it('does not resend notifications if the season was already ended', async () => {
    setupSupabase('ended', 'ended');

    const request = new NextRequest('https://example.test/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ type: 'season', id: 1, status: 'ended' }),
    });

    const response = await PUT(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.notificationsSent).toBe(0);
    expect(mockNotificationInsert).not.toHaveBeenCalled();
    expect(mockDeliverPushNotifications).not.toHaveBeenCalled();
  });
});

import { expect, type Page } from '@playwright/test';

export const e2eManager = {
  id: 'e2e-manager',
  email: 'e2e-manager@example.test',
};

const password = 'E2E-only-password';

export async function installMockSignIn(page: Page) {
  const now = Math.floor(Date.now() / 1000);
  const accessToken = [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify({
      sub: e2eManager.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: e2eManager.email,
      iat: now,
      exp: now + 60 * 60,
    })).toString('base64url'),
    'e2e-test-signature',
  ].join('.');
  const refreshToken = 'e2e-test-refresh-token';
  const session = {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'bearer',
    expires_in: 60 * 60,
    expires_at: now + 60 * 60,
    user: e2eManager,
  };

  await page.route(/\/auth\/v1\/user(?:\?.*)?$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...e2eManager,
        aud: 'authenticated',
        role: 'authenticated',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: {},
        created_at: new Date(now * 1000).toISOString(),
      }),
    });
  });

  await page.route('**/api/auth/signin', async (route) => {
    const requestBody = route.request().postDataJSON() as { email?: string; password?: string };
    expect(requestBody).toEqual({ email: e2eManager.email, password });

    await page.context().addCookies([
      {
        name: 'sb-auth-token',
        value: accessToken,
        url: new URL(route.request().url()).origin,
        httpOnly: true,
        sameSite: 'Lax',
      },
      {
        name: 'sb-refresh-token',
        value: refreshToken,
        url: new URL(route.request().url()).origin,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        message: 'Signed in successfully',
        user: e2eManager,
        session,
      }),
    });
  });
}

export async function installManagerShellMocks(page: Page, options: {
  role?: 'user' | 'admin';
  notifications?: Array<{
    id: number;
    type: string;
    title: string;
    message: string;
    is_read: boolean;
    created_at: string;
    metadata?: Record<string, unknown> | null;
  }>;
} = {}) {
  const role = options.role ?? 'user';
  const notifications = options.notifications ?? [];

  await page.route('**/api/user/profile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        profile: {
          id: e2eManager.id,
          username: 'e2e-manager',
          display_name: 'E2E Manager',
          avatar_url: null,
          role,
          is_premium: false,
          subscription_tier: 'free',
          theme_preference: 'dark',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      }),
    });
  });

  await page.route('**/api/user/quick-stats', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        bankBalance: 57,
        freeTransfers: 2,
        globalRank: 1,
        totalPoints: 4271.05,
        gameweek: {
          gameweek_number: 7,
          deadline: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
          status: 'active',
        },
      }),
    });
  });

  await page.route(/\/api\/notifications(?:\?.*)?$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        notifications,
        unreadCount: notifications.filter((notification) => !notification.is_read).length,
        nextCursor: null,
      }),
    });
  });

  await page.route('**/api/data/freshness/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        lastUpdated: new Date().toISOString(),
        freshness: 'fresh',
      }),
    });
  });

  await page.route('**/api/matches?*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ matches: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 1 } }),
    });
  });
}

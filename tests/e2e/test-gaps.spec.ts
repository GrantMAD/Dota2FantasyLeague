import { expect, test, type Page } from '@playwright/test';
import { e2eManager, installManagerShellMocks, installMockSignIn } from './helpers/auth';

async function signIn(page: Page) {
  await installMockSignIn(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill(e2eManager.email);
  await page.getByRole('textbox', { name: 'Password' }).fill('E2E-only-password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function installFallbacks(page: Page) {
  await page.route('**/api/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/api/dashboard/stats', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        fantasySeasonId: 1,
        activeSquadCount: 1,
        squadValue: 43,
        bankBalance: 57,
        totalPoints: 4271.05,
        globalRank: 1,
        freeTransfers: 2,
        gameweek: { gameweek_number: 7, deadline: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(), status: 'active' },
        captain: null,
        viceCaptain: null,
        starters: [],
        leagueStandings: [],
      }),
    });
  });
  await page.route('**/api/dashboard/whats-new', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ events: [], gameweek: null, updates: [] }),
    });
  });
}

test.describe('uncovered shared UI', () => {
  test('help page keeps FAQ answers interactive in the server-rendered page', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);
    await page.goto('/help');

    const faq = page.getByRole('button', { name: 'How do I join a league?' });
    await expect(faq).toHaveAttribute('aria-expanded', 'false');
    await faq.click();
    await expect(faq).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/browse public leagues or join a private league/)).toBeVisible();
  });

  test('opens the command palette, searches, and navigates to a player', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/command-search?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          players: [{
            id: 280,
            name: 'Yatoro',
            in_game_name: 'Yatoro',
            primary_role: 'Carry',
            current_price: 12,
            professional_teams: { name: 'Team Spirit' },
          }],
          leagues: [],
          managers: [],
          fantasyTeams: [],
          tournaments: [],
        }),
      });
    });
    await signIn(page);

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+K' : 'Control+K');
    const search = page.getByRole('combobox', { name: 'Search players, managers, fantasy teams, leagues, and tournaments' });
    await expect(search).toBeFocused();
    await search.fill('Yato');
    await expect(page.getByText('Yatoro', { exact: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/players\/280$/);
  });

  test('command palette shows an API error and can close with Escape', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/command-search?*', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Search unavailable' }),
      });
    });
    await signIn(page);

    await page.keyboard.press('Control+K');
    await page.getByRole('combobox').fill('Yato');
    await expect(page.getByText('Search is temporarily unavailable. Please try again.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
  });

  test('notification dropdown renders its empty state', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, {
      notifications: [{
        id: 41,
        type: 'league_activity',
        title: 'League update',
        message: 'Rivals joined the circuit',
        is_read: false,
        created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        metadata: { league_id: 9 },
      }],
    });
    await signIn(page);

    await page.getByRole('button', { name: 'Open notifications' }).click();
    await expect(page.getByText('You are all caught up.')).toBeVisible();
  });

  test('header and navigation expose the expected manager destinations', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);

    await page.getByRole('button', { name: 'Open user menu' }).click();
    await expect(page.getByRole('link', { name: 'View your profile' }).getByText('E2E Manager')).toBeVisible();
    await page.getByRole('link', { name: /Transfers.*Browse players and make transfers/ }).click();
    await expect(page).toHaveURL(/\/transfers$/);
  });

  test('sidebar can collapse and persist its state', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);

    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-sidebar-collapsed', 'true');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  });
});

test.describe('uncovered fantasy workflows', () => {
  test('leagues create form validates and creates a league', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/leagues', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ leagues: [], lastRecalculatedAt: null }),
        });
      } else {
        const body = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              id: 77,
              name: body.name,
              type: body.type,
              privacyLevel: body.privacyLevel,
              description: body.description,
              maxParticipants: body.maxParticipants,
              currentParticipants: 1,
              inviteCode: 'TEST77',
              status: 'active',
              standings: [],
              fixtures: [],
            },
          }),
        });
      }
    });
    await signIn(page);

    await page.goto('/leagues');
    await page.getByRole('button', { name: 'Create League' }).click();
    const createDialog = page.getByRole('dialog', { name: 'Create a League' });
    const createButton = page.getByRole('button', { name: 'Create League', exact: true }).last();
    await expect(createButton).toBeDisabled();
    await page.getByLabel('League Name').fill('Test Fantasy Cup');
    await page.getByLabel('Description').fill('A league for testing');
    await expect(createButton).toBeEnabled();
    const createRequest = page.waitForRequest((request) =>
      request.url().includes('/api/leagues') && request.method() === 'POST');
    await createButton.click();
    const request = await createRequest;
    await expect(createDialog).toBeHidden();
    await expect(page.getByText('League Created')).toBeVisible();
    expect(request.postDataJSON()).toMatchObject({ name: 'Test Fantasy Cup' });
  });

  test('leagues join form validates and joins with an invite code', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    let joinRequest: unknown;
    await page.route('**/api/leagues', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leagues: [], lastRecalculatedAt: null }) });
      } else {
        joinRequest = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              id: 78,
              name: 'Rival Cup',
              type: 'classic',
              privacyLevel: 'private',
              description: '',
              maxParticipants: 10,
              currentParticipants: 2,
              inviteCode: 'RIVAL',
              status: 'active',
              standings: [],
              fixtures: [],
            },
            message: 'Successfully joined Rival Cup!',
          }),
        });
      }
    });
    await signIn(page);

    await page.goto('/leagues');
    await page.getByRole('button', { name: 'Join with Code' }).click();
    const joinButton = page.getByRole('button', { name: 'Join League', exact: true });
    await expect(joinButton).toBeDisabled();
    await page.getByRole('textbox', { name: 'Invite Code' }).fill('rival');
    await expect(joinButton).toBeEnabled();
    await joinButton.click();
    await expect(page.getByRole('dialog', { name: 'Join by Invite Code' }).getByText('Successfully joined Rival Cup!')).toBeVisible();
    expect(joinRequest).toEqual({ action: 'join', inviteCode: 'RIVAL' });
  });

  test('transfer rejects a role mismatch before submission', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    let transferRequestCount = 0;
    await page.route('**/api/fantasy/transfer-context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 20,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: [1, 2, 3, 4, 5, 6, 7, 8],
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.has('ids')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [
            { id: 1, name: 'Carry One', in_game_name: 'Carry One', primary_role: 'Carry', current_price: 10, recent_points: 12, profile_image_url: null, professional_teams: { name: 'Team A' } },
            { id: 2, name: 'Mid One', in_game_name: 'Mid One', primary_role: 'Mid', current_price: 9, recent_points: 11, profile_image_url: null, professional_teams: { name: 'Team B' } },
          ] }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [
            { id: 1, name: 'Carry One', in_game_name: 'Carry One', primary_role: 'Carry', current_price: 10, recent_points: 12, profile_image_url: null, professional_teams: { name: 'Team A' } },
            { id: 9, name: 'New Mid', in_game_name: 'New Mid', primary_role: 'Mid', current_price: 12, recent_points: 15, profile_image_url: null, professional_teams: { name: 'Team I' } },
          ], total: 2 }),
        });
      }
    });
    await page.route('**/api/fantasy/transfer', async (route) => {
      transferRequestCount += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await signIn(page);

    await page.goto('/transfers');
    await page.getByRole('row').filter({ hasText: 'New Mid' }).getByTitle('Select to buy').click();
    await page.getByRole('row').filter({ hasText: 'Carry One' }).getByTitle('In your squad').click();
    await expect(page.getByText('Role mismatch')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm Transfer' })).toBeDisabled();
    expect(transferRequestCount).toBe(0);
  });

  test('transfer market pagination loads the next page and updates its player rows', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    const makePlayer = (id: number, name: string) => ({
      id,
      name,
      in_game_name: name,
      primary_role: 'Carry',
      current_price: 10,
      recent_points: 12,
      gameweek_points: 8,
      profile_image_url: null,
      professional_teams: { name: 'Test Team' },
    });
    const ownedPlayers = Array.from({ length: 8 }, (_, index) =>
      makePlayer(index + 1, `Owned Player ${index + 1}`));
    const marketPlayers = Array.from({ length: 21 }, (_, index) =>
      makePlayer(index + 100, `Market Player ${index + 1}`));
    const requestedOffsets: string[] = [];

    await page.route('**/api/fantasy/transfer-context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 20,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: ownedPlayers.map((player) => player.id),
          ownedPlayers,
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.has('ids')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: ownedPlayers }) });
        return;
      }

      const offset = url.searchParams.get('offset') ?? '0';
      requestedOffsets.push(offset);
      const start = Number(offset);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: marketPlayers.slice(start, start + 20), total: marketPlayers.length }),
      });
    });
    await signIn(page);

    await page.goto('/transfers');
    await expect(page.getByText('Market Player 1', { exact: true })).toBeVisible();
    await expect(page.getByText('Market Player 21', { exact: true })).toHaveCount(0);

    const nextPageRequest = page.waitForRequest((request) =>
      request.url().includes('/api/players?') &&
      new URL(request.url()).searchParams.get('offset') === '20');
    await page.getByRole('button', { name: 'Next →' }).click();
    await nextPageRequest;

    await expect(page.getByText('Market Player 21', { exact: true })).toBeVisible();
    await expect(page.getByText('Market Player 1', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '← Previous' })).toBeEnabled();
    expect(requestedOffsets).toContain('20');
  });

  test('notifications load more results, deduplicate overlapping records, and end pagination', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    const createdAt = new Date().toISOString();
    const firstNotification = {
      id: 501,
      type: 'league_activity',
      title: 'First notification',
      message: 'First page item',
      is_read: false,
      created_at: createdAt,
      metadata: { league_id: 9 },
    };
    const duplicateNotification = { ...firstNotification };
    const nextNotification = {
      ...firstNotification,
      id: 502,
      title: 'Second notification',
      message: 'Second page item',
    };
    let cursorRequestCount = 0;

    await page.route('**/api/notifications?*', async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('cursor') === 'page-2') {
        cursorRequestCount += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            notifications: [duplicateNotification, nextNotification],
            unreadCount: 2,
            nextCursor: null,
          }),
        });
        return;
      }
      if (url.searchParams.get('category') === 'all') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            notifications: [firstNotification],
            unreadCount: 2,
            nextCursor: 'page-2',
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ notifications: [], unreadCount: 0, nextCursor: null }),
      });
    });
    await signIn(page);

    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
    await expect(page.getByText('First notification', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Load more notifications' }).click();

    await expect(page.getByText('Second notification', { exact: true })).toBeVisible();
    await expect(page.getByText('First notification', { exact: true })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Load more notifications' })).toHaveCount(0);
    expect(cursorRequestCount).toBe(1);
  });

  test('mobile navigation and league dialog remain usable in a phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);
    await page.goto('/leagues');

    await page.getByRole('button', { name: 'Create League' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create a League' });
    await expect(dialog).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox).not.toBeNull();
    if (!dialogBox) throw new Error('League dialog has no visible bounding box.');
    expect(dialogBox.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox.y).toBeGreaterThanOrEqual(0);
    expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(390);
    expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(844);
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('button', { name: 'Toggle mobile menu' }).click();
    const mobileDrawer = page.locator('[aria-label="Mobile navigation drawer"]');
    await expect(mobileDrawer).toHaveAttribute('aria-hidden', 'false');
    await mobileDrawer.getByRole('link', { name: /Transfers/ }).click();
    await expect(page).toHaveURL(/\/transfers$/);
    await expect(mobileDrawer).toHaveAttribute('aria-hidden', 'true');
  });
});

test.describe('admin UI', () => {
  test('admin navigation and dashboard render mocked metrics', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    await page.route('**/api/admin/metrics', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          metrics: {
            activeUsers: 25,
            totalFantasyTeams: 18,
            activeLeagues: 6,
            currentSeason: 'Test Season',
            activeGameweek: 'Gameweek 7 active',
            lastSyncTime: '2026-11-29 12:00',
            dataConflicts: 2,
            lowQualityRecords: 3,
            failedJobs: 1,
          },
        }),
      });
    });
    await signIn(page);

    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Admin Console' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toBeVisible();
    await expect(page.getByText('25', { exact: true })).toBeVisible();
    await expect(page.getByText('Test Season', { exact: true })).toBeVisible();
  });

  test('admin observability renders degraded health and refreshes', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    let observabilityRequests = 0;
    await page.route('**/api/admin/observability', async (route) => {
      observabilityRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          summary: { configuredJobs: 22, runningJobs: 1, recentRuns: 40, recentFailures: 2, averageDurationMs: 812 },
          health: {
            status: 'degraded',
            healthy: false,
            failedJobs: ['fetch-matches'],
            runningJobs: ['recalculate-gameweeks'],
            staleJobs: ['update-player-prices'],
            unknownJobs: ['purge-inactive-data'],
            skippedJobs: [],
          },
          recentRuns: [
            { job_name: 'fetch-matches', status: 'failed', started_at: '2026-11-29T12:00:00Z', error_message: 'Provider timeout' },
          ],
        }),
      });
    });
    await signIn(page);

    await page.goto('/admin/observability');
    await expect(page.getByRole('heading', { name: 'Live Observability' })).toBeVisible();
    await expect(page.getByText('System health:', { exact: false })).toBeVisible();
    await expect(page.getByText(/System health:\s*Degraded/)).toBeVisible();
    await expect(page.getByText('Provider timeout')).toBeVisible();

    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect.poll(() => observabilityRequests).toBe(2);
  });

  test('admin issue reports filters and updates a report status', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    let currentStatus = 'new';
    const requestedStatuses: string[] = [];
    let patchBody: { report_id?: number; status?: string; resolution_note?: string } | null = null;
    await page.route('**/api/admin/issue-reports**', async (route) => {
      if (route.request().method() === 'PATCH') {
        const requestBody = route.request().postDataJSON() as {
          report_id?: number;
          status?: string;
          resolution_note?: string;
        };
        patchBody = requestBody;
        currentStatus = requestBody.status ?? currentStatus;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            report: { id: 12, status: currentStatus, resolution_note: requestBody.resolution_note },
            status_changed: true,
          }),
        });
      } else {
        const url = new URL(route.request().url());
        const statusFilter = url.searchParams.get('status') ?? 'all';
        requestedStatuses.push(statusFilter);
        const visible = statusFilter === 'all' || statusFilter === currentStatus;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            reports: visible ? [{
              id: 12,
              user_id: e2eManager.id,
              title: 'Dashboard layout issue',
              description: 'The panel overlaps on mobile.',
              category: 'ui',
              impact: 'medium',
              severity: 'medium',
              status: currentStatus,
              resolution_note: null,
              reporter_name: 'E2E Manager',
              reporter: { id: e2eManager.id, username: 'e2e-manager', display_name: 'E2E Manager' },
              page_url: null,
              screenshot_url: null,
              resolved_at: null,
              created_at: '2026-11-29T12:00:00Z',
              updated_at: '2026-11-29T12:00:00Z',
            }] : [],
            history: [],
            total: visible ? 1 : 0,
          }),
        });
      }
    });
    await signIn(page);

    await page.goto('/admin/issue-reports');
    await expect(page.getByRole('heading', { name: 'Issue reports' })).toBeVisible();
    await expect(page.getByText('Dashboard layout issue')).toBeVisible();
    await page.getByLabel('Status').first().selectOption('new');
    await expect.poll(() => requestedStatuses).toContain('new');

    await page.getByLabel('Update status').selectOption('resolved');
    await page.getByLabel('Resolution or progress note').fill('Verified the fix in production.');
    await page.getByRole('button', { name: 'Save update' }).click();

    await expect(page.getByText('Status updated')).toBeVisible();
    await expect(page.getByText('No issue reports match these filters.')).toBeVisible();
    expect(patchBody).toEqual({
      report_id: 12,
      status: 'resolved',
      resolution_note: 'Verified the fix in production.',
    });
    expect(requestedStatuses).toContain('new');
  });
});

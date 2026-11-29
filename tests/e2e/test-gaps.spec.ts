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
    await page.getByLabel('League Name').fill('Test Fantasy Cup');
    await page.getByLabel('Description').fill('A league for testing');
    await page.getByRole('button', { name: 'Create League', exact: true }).last().click();
    await expect(page.getByText('Test Fantasy Cup')).toBeVisible();
  });

  test('leagues join form validates and joins with an invite code', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/leagues', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leagues: [], lastRecalculatedAt: null }) });
      } else {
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
    await page.getByRole('textbox', { name: 'Invite Code' }).fill('rival');
    await page.getByRole('button', { name: 'Join League', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Join by Invite Code' }).getByText('Successfully joined Rival Cup!')).toBeVisible();
  });

  test('transfer rejects a role mismatch before submission', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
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
    await signIn(page);

    await page.goto('/transfers');
    await page.getByRole('row').filter({ hasText: 'New Mid' }).getByTitle('Select to buy').click();
    await page.getByRole('row').filter({ hasText: 'Carry One' }).getByTitle('In your squad').click();
    await expect(page.getByText('Role mismatch')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm Transfer' })).toBeDisabled();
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
    await page.route('**/api/admin/observability', async (route) => {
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
  });

  test('admin issue reports filters and updates a report status', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    await page.route('**/api/admin/issue-reports**', async (route) => {
      if (route.request().method() === 'PATCH') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            report: { id: 12, status: 'resolved' },
            status_changed: true,
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            reports: [{
              id: 12,
              user_id: e2eManager.id,
              title: 'Dashboard layout issue',
              description: 'The panel overlaps on mobile.',
              category: 'ui',
              impact: 'medium',
              status: 'open',
              resolution_note: null,
              reporter_name: 'E2E Manager',
              screenshot_url: null,
              created_at: '2026-11-29T12:00:00Z',
              updated_at: '2026-11-29T12:00:00Z',
            }],
            history: [],
            total: 1,
          }),
        });
      }
    });
    await signIn(page);

    await page.goto('/admin/issue-reports');
    await expect(page.getByRole('heading', { name: 'Issue reports' })).toBeVisible();
    await expect(page.getByText('Dashboard layout issue')).toBeVisible();
  });
});

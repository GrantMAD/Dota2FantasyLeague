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

async function createDashboardSuccessToast(page: Page) {
  await page.getByRole('button', { name: /Set Goals/ }).click();
  await page.getByRole('button', { name: 'Save Goals' }).click();
  await expect(page.getByText('Season goals updated successfully', { exact: true })).toBeVisible();
}

test.describe('uncovered shared UI', () => {
  test('landing header stays on one line at phone widths', async ({ page }) => {
    await page.goto('/');

    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 800 });
      const brand = page.getByRole('link', { name: 'Fantasy Dota 2' }).first();
      const actions = page.locator('header nav > div');
      const textLineCount = await brand.locator('span').evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      });
      const brandBox = await brand.boundingBox();
      const actionsBox = await actions.boundingBox();

      expect(textLineCount).toBe(1);
      expect(brandBox).not.toBeNull();
      expect(actionsBox).not.toBeNull();
      expect(brandBox!.x + brandBox!.width).toBeLessThanOrEqual(actionsBox!.x);
    }
  });

  test('landing hero content starts closer to the header on phone widths', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/');
    const hero = page.locator('main > section').first();
    const seasonPill = page.getByText('Season 2026 Live', { exact: true }).locator('xpath=..');
    await seasonPill.evaluate((element) =>
      Promise.all(element.parentElement?.getAnimations().map((animation) => animation.finished) ?? [])
    );

    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const headerBottom = await page.locator('header').evaluate((element) => element.getBoundingClientRect().bottom);
      const pillTop = await seasonPill.evaluate((element) => element.getBoundingClientRect().top);

      expect(pillTop - headerBottom).toBeLessThanOrEqual(32);
    }

    await page.setViewportSize({ width: 768, height: 900 });
    await expect(hero).toHaveClass(/sm:justify-center/);
  });

  test('banner theme picker remains within a narrow viewport', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/user/profile', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            profile: {
              id: 'manager-1',
              username: 'mobile-manager',
              display_name: 'Mobile Manager',
              created_at: '2025-01-01T00:00:00.000Z',
              member_since: '2025-01-01T00:00:00.000Z',
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.setViewportSize({ width: 320, height: 844 });
    await signIn(page);
    await page.goto('/profile');
    await page.getByRole('button', { name: /Banner:/ }).click();

    const dialog = page.getByRole('dialog', { name: 'Choose Banner Theme' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  });

  test('rules section navigation stays compact and horizontally scrollable on phones', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto('/rules');

    const nav = page.getByRole('navigation', { name: 'Rules sections' });
    await expect(nav).toBeVisible();
    const dimensions = await nav.evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(dimensions.height).toBeLessThan(80);
    expect(dimensions.scrollWidth).toBeGreaterThan(dimensions.clientWidth);
  });

  test('signup brand starts near the top of the screen on phone widths', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/signup');
    const brand = page.getByRole('link', { name: 'Fantasy Dota 2' }).first();

    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const bounds = await brand.boundingBox();

      expect(bounds).not.toBeNull();
      expect(bounds!.y).toBeLessThanOrEqual(48);
    }
  });

  test('landing trust benefits match the centered sign-in style on phone widths', async ({ page }) => {
    await page.goto('/');

    const benefits = page.getByRole('list', { name: 'Platform benefits' });
    const items = benefits.getByRole('listitem');
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(items).toHaveCount(3);
      await expect(items.nth(1)).toHaveText('No credit card required');
      const style = await benefits.evaluate((element) => {
        const computed = getComputedStyle(element);
        return {
          flexWrap: computed.flexWrap,
          justifyContent: computed.justifyContent,
          fontSize: computed.fontSize,
          fontWeight: computed.fontWeight,
        };
      });

      expect(style).toEqual({
        flexWrap: 'wrap',
        justifyContent: 'center',
        fontSize: '11px',
        fontWeight: '500',
      });
    }
  });

  test('landing hero actions fill the mobile content width and return to inline sizing', async ({ page }) => {
    await page.goto('/');

    const actions = page.locator('#hero-signup-cta').locator('xpath=..');
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }));
      const { containerWidth, signupWidth, loginWidth } = await actions.evaluate((element) => ({
        containerWidth: element.getBoundingClientRect().width,
        signupWidth: element.querySelector('#hero-signup-cta')!.getBoundingClientRect().width,
        loginWidth: element.querySelector('#hero-login-cta')!.getBoundingClientRect().width,
      }));

      expect(signupWidth).toBeCloseTo(containerWidth, 0);
      expect(loginWidth).toBeCloseTo(containerWidth, 0);
    }

    await page.setViewportSize({ width: 768, height: 900 });
    await actions.evaluate((element) => Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    ));
    const { signupY, signupWidth, loginY, loginWidth } = await actions.evaluate((element) => {
      const signupBounds = element.querySelector('#hero-signup-cta')!.getBoundingClientRect();
      const loginBounds = element.querySelector('#hero-login-cta')!.getBoundingClientRect();
      return {
        signupY: signupBounds.y,
        signupWidth: signupBounds.width,
        loginY: loginBounds.y,
        loginWidth: loginBounds.width,
      };
    });
    expect(signupY).toBe(loginY);
    expect(signupWidth).not.toBe(loginWidth);
  });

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

  test('help role-benchmarks link opens the matching Rules section', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);
    await page.goto('/help');

    await page.getByRole('link', { name: 'View role benchmarks in Rules →' }).click();

    await expect(page).toHaveURL(/\/rules#roles$/);
    await expect(page.getByRole('heading', { name: 'Role benchmarks at a glance' })).toBeInViewport();
  });

  test('Settings contact-support link opens the private support-report form', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/user/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          profile: {
            id: e2eManager.id,
            username: 'e2e-manager',
            email: e2eManager.email,
            display_name: 'E2E Manager',
            avatar_url: null,
            bio: null,
            country_code: 'US',
            timezone: 'America/New_York',
            email_notifications: true,
            push_notifications: true,
          },
        }),
      });
    });
    await signIn(page);
    await page.goto('/settings?section=security');

    const supportLink = page.getByRole('link', { name: 'Contact support' });
    await expect(supportLink).toHaveAttribute('href', '/report-issue');
    await supportLink.click();

    await expect(page).toHaveURL(/\/report-issue$/);
    await expect(page.getByRole('heading', { name: 'Report an issue' })).toBeVisible();
  });

  test('validates issue screenshot files and allows selecting the same file again', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/user/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          profile: {
            id: e2eManager.id,
            username: 'e2e-manager',
            email: e2eManager.email,
            display_name: 'E2E Manager',
            avatar_url: null,
            bio: null,
            country_code: 'US',
            timezone: 'America/New_York',
            email_notifications: true,
            push_notifications: true,
          },
        }),
      });
    });
    await page.route('**/api/issue-reports*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ reports: [], history: [] }),
      });
    });
    await signIn(page);
    await page.goto('/report-issue');

    const screenshotInput = page.locator('#issue-screenshot');
    await screenshotInput.setInputFiles({
      name: 'unsupported.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('unsupported image'),
    });
    await expect(page.getByRole('alert').filter({ hasText: 'Choose a JPEG, PNG, or WebP image.' })).toBeVisible();
    await expect(screenshotInput).toHaveValue('');

    const validScreenshot = {
      name: 'screenshot.png',
      mimeType: 'image/png',
      buffer: Buffer.from('test image'),
    };
    await screenshotInput.setInputFiles(validScreenshot);
    await expect(page.getByText('screenshot.png')).toBeVisible();
    await page.getByRole('button', { name: 'Remove screenshot' }).click();
    await screenshotInput.setInputFiles(validScreenshot);
    await expect(page.getByText('screenshot.png')).toBeVisible();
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

  test('command palette manager and fantasy-team results open the manager details', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    const managerLookupIds: string[] = [];
    const managerDetailsIds: string[] = [];
    await page.route('**/api/command-search?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          players: [],
          leagues: [],
          managers: [{ id: 'manager-9', username: 'alice', display_name: 'Alice Manager', avatar_url: null }],
          fantasyTeams: [{
            id: 8,
            name: 'Team Valor',
            fantasy_seasons: { user_id: 'manager-9', users: { username: 'alice', display_name: 'Alice Manager' } },
          }],
          tournaments: [],
        }),
      });
    });
    await page.route('**/api/leaderboard?*', async (route) => {
      const requestUrl = new URL(route.request().url());
      const managerId = requestUrl.searchParams.get('managerId');
      if (!managerId) {
        await route.continue();
        return;
      }
      managerLookupIds.push(managerId);

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          managerEntry: {
            id: 8,
            rank: 7,
            total_points: 350,
            gameweek_points: 22,
            fantasy_teams: {
              id: 123,
              user_id: 'manager-9',
              name: 'Team Valor',
              profiles: { username: 'alice', display_name: 'Alice Manager', avatar_url: null, bio: null, country: 'US' },
            },
          },
        }),
      });
    });
    await page.route('**/api/leaderboard/managers/**', async (route) => {
      managerDetailsIds.push(new URL(route.request().url()).pathname.split('/').pop() ?? '');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          manager: {
            username: 'alice',
            displayName: 'Alice Manager',
            avatarUrl: null,
            bio: null,
            country: 'United States',
            countryCode: 'US',
            memberSince: null,
            teamName: 'Team Valor',
            totalPoints: 350,
            globalRank: 7,
            gameweekPoints: 22,
          },
          squad: [],
          recentGameweeks: [],
        }),
      });
    });
    await signIn(page);

    await page.keyboard.press('Control+K');
    const search = page.getByRole('combobox', { name: 'Search players, managers, fantasy teams, leagues, and tournaments' });
    await search.fill('Alice');
    await page.getByRole('option', { name: /Alice Manager @alice/ }).click();
    await expect.poll(() => managerLookupIds).toContain('manager-9');
    await expect.poll(() => managerDetailsIds).toEqual(['123']);
    await expect(page.getByRole('heading', { name: 'Alice Manager' })).toBeVisible();
    await expect(page).toHaveURL(/\/leaderboard$/);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+K');
    await page.getByRole('combobox', { name: 'Search players, managers, fantasy teams, leagues, and tournaments' }).fill('Valor');
    await page.getByRole('option', { name: /Team Valor Owned by Alice/ }).click();
    await expect(page.getByRole('heading', { name: 'Alice Manager' })).toBeVisible();
    await expect(page).toHaveURL(/\/leaderboard$/);
  });

  test('command palette offers all primary quick-navigation destinations', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);

    await page.keyboard.press('Control+K');
    const search = page.getByRole('combobox', { name: 'Search players, managers, fantasy teams, leagues, and tournaments' });
    for (const destination of ['Friends', 'Analytics', 'Profile', 'Settings', 'Notifications', 'Matches', 'Tournaments', 'Rules', 'Help']) {
      await search.fill(destination);
      await expect(page.getByRole('option').filter({ hasText: destination }).first()).toBeVisible();
    }

    await search.fill('Notifications');
    await page.getByRole('option').filter({ hasText: 'Notifications' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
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

  test('mobile toast sits below the header and the page guide stays in document flow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);
    await createDashboardSuccessToast(page);

    const mobileLayout = await page.evaluate(() => {
      const header = document.querySelector('.dashboard-header');
      const toastContainer = document.querySelector('.toast-stack-item')?.closest('[aria-label="Notifications"]');
      const guide = document.querySelector('[aria-label="Open page guide"]');
      return {
        headerBottom: header?.getBoundingClientRect().bottom ?? 0,
        toastTop: toastContainer?.getBoundingClientRect().top ?? 0,
        guidePosition: guide ? getComputedStyle(guide.parentElement!).position : '',
      };
    });
    expect(mobileLayout.toastTop).toBeGreaterThanOrEqual(mobileLayout.headerBottom + 10);
    expect(mobileLayout.toastTop).toBeLessThanOrEqual(mobileLayout.headerBottom + 14);
    expect(mobileLayout.guidePosition).not.toBe('fixed');
  });

  test('desktop toast and page guide do not overlap', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);
    await createDashboardSuccessToast(page);

    await expect(page.locator('.toast-stack-item').first()).toBeVisible();
    await page.waitForTimeout(250);
    const desktopDoesOverlap = await page.evaluate(() => {
      const toast = document.querySelector('.toast-stack-item')?.getBoundingClientRect();
      const guide = document.querySelector('[aria-label="Open page guide"]')?.getBoundingClientRect();
      if (!toast || !guide) return false;
      return toast.left < guide.right && toast.right > guide.left
        && toast.top < guide.bottom && toast.bottom > guide.top;
    });
    expect(desktopDoesOverlap).toBe(false);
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

  test('league creation reports a server rejection without closing the form', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/leagues', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ leagues: [], lastRecalculatedAt: null }),
        });
        return;
      }

      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'You have reached the league limit.' }),
      });
    });
    await signIn(page);

    await page.goto('/leagues');
    await page.getByRole('button', { name: 'Create League' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create a League' });
    await page.getByLabel('League Name').fill('Limit Test League');
    await page.getByRole('button', { name: 'Create League', exact: true }).last().click();

    await expect(dialog.getByRole('alert')).toHaveText('You have reached the league limit.');
    await expect(dialog).toBeVisible();
  });

  test('league creation enforces maximum name length and participant boundaries', async ({ page }) => {
    let postCount = 0;
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/leagues', async (route) => {
      if (route.request().method() === 'POST') postCount += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ leagues: [], lastRecalculatedAt: null }),
      });
    });
    await signIn(page);

    await page.goto('/leagues');
    await page.getByRole('button', { name: 'Create League' }).click();
    const createButton = page.getByRole('button', { name: 'Create League', exact: true }).last();
    const nameInput = page.getByLabel('League Name');
    const maxParticipantsInput = page.getByLabel('Max Participants (4-32)');

    await nameInput.fill('A'.repeat(41));
    await maxParticipantsInput.fill('4');
    await expect(page.getByText('League name must be 40 characters or fewer.')).toBeVisible();
    await expect(createButton).toBeDisabled();

    await nameInput.fill('Valid League Name');
    await maxParticipantsInput.fill('3');
    await maxParticipantsInput.blur();
    await expect(page.getByText('Max participants must be between 4 and 32.')).toBeVisible();
    await expect(createButton).toBeDisabled();

    await maxParticipantsInput.fill('33');
    await expect(createButton).toBeDisabled();
    await maxParticipantsInput.fill('32');
    await expect(createButton).toBeEnabled();
    expect(postCount).toBe(0);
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

  test('players pagination loads the requested offset and displays its catalog row', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const requestedOffsets: string[] = [];
    await page.route('**/api/players?*', async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.has('ids')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [] }),
        });
        return;
      }
      const offset = url.searchParams.get('offset') ?? '0';
      requestedOffsets.push(offset);
      const playerNumber = Number(offset) + 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [{
            id: playerNumber,
            name: `Catalog Player ${playerNumber}`,
            in_game_name: `Catalog Player ${playerNumber}`,
            primary_role: 'Carry',
            current_price: 10,
            recent_points: 12,
            gameweek_points: 8,
            ownership_percentage: 10,
            profile_image_url: null,
            availability_status: 'Available',
            professional_teams: { name: 'Test Team' },
          }],
          total: 21,
        }),
      });
    });
    await signIn(page);

    await page.goto('/players?search=Catalog&page=2');
    await expect.poll(() => requestedOffsets).toContain('20');

    const mobileCard = page.getByTestId('players-mobile-card');
    await expect(mobileCard).toContainText('Catalog Player 21');
    await expect(mobileCard.getByRole('link', { name: 'View profile' })).toBeVisible();
    await expect(mobileCard.getByRole('button', { name: 'Add Catalog Player 21 to watchlist' })).toBeVisible();
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(390);
    expect(requestedOffsets).toContain('20');
  });

  test('matches pagination sends the next page and displays its fixtures', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    const requestedPages: string[] = [];
    await page.route(/\/api\/matches(?:\?.*)?$/, async (route) => {
      const url = new URL(route.request().url());
      const requestedPage = url.searchParams.get('page') ?? '1';
      requestedPages.push(requestedPage);
      const pageNumber = Number(requestedPage);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          matches: [{
            id: pageNumber,
            status: 'scheduled',
            scheduled_at: '2027-01-01T12:00:00.000Z',
            duration_seconds: null,
            radiant_team_id: 1,
            dire_team_id: 2,
            winner_team_id: null,
            radiant_team: { id: 1, name: `Page ${pageNumber} Radiant` },
            dire_team: { id: 2, name: `Page ${pageNumber} Dire` },
            tournaments: { id: 1, name: 'Test Tournament', slug: 'test-tournament' },
          }],
          tournaments: [],
          pagination: { page: pageNumber, limit: 24, total: 25, totalPages: 2 },
          counts: { all: 25, live: 25, upcoming: 25, completed: 0 },
        }),
      });
    });
    await signIn(page);

    await page.goto('/matches');
    const filteredPageResponse = page.waitForResponse((response) =>
      response.url().includes('/api/matches?') &&
      new URL(response.url()).searchParams.get('search') === 'Page' &&
      new URL(response.url()).searchParams.get('page') === '1');
    await page.getByRole('textbox', { name: 'Search teams and tournaments' }).fill('Page');
    await filteredPageResponse;
    await expect(page.getByText('Page 1 Radiant', { exact: true })).toBeVisible();
    await expect(page.getByText('Page 1 of 2')).toBeVisible();

    const nextPageResponse = page.waitForResponse((response) =>
      response.url().includes('/api/matches?') &&
      new URL(response.url()).searchParams.get('page') === '2');
    const nextPageButton = page.getByRole('button', { name: 'Next', exact: true });
    await nextPageButton.focus();
    await nextPageButton.press('Enter');
    await nextPageResponse;

    await expect(page.getByText('Page 2 Radiant', { exact: true })).toBeVisible();
    expect(requestedPages).toContain('2');
  });

  test('leaderboard pagination requests page two and replaces ranked managers', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const requestedPages: string[] = [];
    const managerDetailsIds: string[] = [];
    await page.route('**/api/leaderboard?*', async (route) => {
      const url = new URL(route.request().url());
      const requestedPage = url.searchParams.get('page') ?? '1';
      requestedPages.push(requestedPage);
      const pageNumber = Number(requestedPage);
      const leaderboard = pageNumber === 1
        ? Array.from({ length: 50 }, (_, index) => ({
          id: index + 1,
          rank: index + 1,
          previous_rank: null,
          total_points: 5000 - index,
          gameweek_points: 50 - index,
          is_pinned: false,
          fantasy_teams: {
            id: index + 1,
            name: `Page One Squad ${index + 1}`,
            user_id: `manager-${index + 1}`,
            profiles: { username: `manager-${index + 1}`, display_name: `Page One Manager ${index + 1}`, country: 'United States', country_code: 'US' },
          },
        }))
        : [{
          id: 51,
          rank: 51,
          previous_rank: null,
          total_points: 4900,
          gameweek_points: 20,
          is_pinned: false,
          fantasy_teams: {
            id: 51,
            name: 'Page Two Squad',
            user_id: 'manager-51',
            profiles: { username: 'manager-51', display_name: 'Page Two Manager', country: 'United States', country_code: 'US' },
          },
        }];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ leaderboard, currentUserId: null }),
      });
    });
    await page.route('**/api/leaderboard/managers/**', async (route) => {
      managerDetailsIds.push(new URL(route.request().url()).pathname.split('/').pop() ?? '');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          manager: {
            username: 'page_one_manager_1',
            displayName: 'Page One Manager 1',
            avatarUrl: null,
            bio: null,
            country: 'United States',
            countryCode: 'US',
            memberSince: null,
            teamName: 'Page One Squad 1',
            totalPoints: 4999,
            globalRank: 1,
            gameweekPoints: 50,
          },
          squad: [],
          recentGameweeks: [],
        }),
      });
    });
    await signIn(page);

    await page.goto('/leaderboard?country=US');
    const mobileCards = page.getByTestId('leaderboard-mobile-card');
    await expect(mobileCards.first()).toContainText('Page One Squad 1');
    const managerDetailsButton = mobileCards.first().getByRole('button', { name: "View Page One Manager 1's manager details" });
    await expect(managerDetailsButton).toBeVisible();
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(390);
    await managerDetailsButton.click();
    await expect(page.getByRole('heading', { name: 'Page One Manager 1' })).toBeVisible();
    await expect.poll(() => managerDetailsIds).toEqual(['1']);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();

    const nextPageRequest = page.waitForRequest((request) =>
      request.url().includes('/api/leaderboard?') &&
      new URL(request.url()).searchParams.get('page') === '2');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await nextPageRequest;

    await expect(mobileCards).toHaveCount(1);
    await expect(mobileCards.first()).toContainText('Page Two Squad');
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
    expect(requestedPages).toContain('2');
  });

  test('friends feed loads the next cursor page and appends activity', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    const activity = (activityId: string, title: string) => ({
      activity_id: activityId,
      activity_type: 'transfer',
      user_id: 'friend-1',
      username: 'friend',
      display_name: 'Fantasy Friend',
      avatar_url: null,
      season_id: 1,
      season_name: 'Test Season',
      gameweek_id: 7,
      gameweek_number: 7,
      title,
      players_in: [],
      players_out: [],
      chip: null,
      gameweek_points: 20,
      total_points: 400,
      gameweek_rank: 5,
      previous_gameweek_rank: 6,
      global_rank: 10,
      updated_at: new Date().toISOString(),
      lineup_changes: null,
    });
    let cursorRequestCount = 0;
    await page.route(/\/api\/friends\/feed(?:\?.*)?$/, async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('cursor') === 'activity-page-2') {
        cursorRequestCount += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ activities: [activity('activity-2', 'Second feed activity')], nextCursor: null }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ activities: [activity('activity-1', 'First feed activity')], nextCursor: 'activity-page-2' }),
      });
    });
    await signIn(page);

    await page.goto('/friends');
    await expect(page.getByText('First feed activity')).toBeVisible();
    await page.getByRole('button', { name: 'Load more activity' }).click();

    await expect(page.getByText('Second feed activity')).toBeVisible();
    await expect(page.getByText('First feed activity')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load more activity' })).toHaveCount(0);
    expect(cursorRequestCount).toBe(1);
  });

  test('transfer rejects a role mismatch before submission', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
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
            { id: 9, name: 'New Mid', in_game_name: 'New Mid', primary_role: 'Mid', current_price: 12, recent_points: 15, gameweek_points: 8, ownership_percentage: 12.3, profile_image_url: null, professional_teams: { name: 'Team I' } },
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
    const newMidRow = page.getByRole('row').filter({ hasText: 'New Mid' });
    await expect(newMidRow).toContainText('Form 15');
    await expect(newMidRow).toContainText('Own 12.3%');
    await expect(newMidRow).toContainText('Last GW 8');
    const selectButton = newMidRow.getByRole('button', { name: 'Select New Mid' });
    const selectButtonBox = await selectButton.boundingBox();
    expect(selectButtonBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(selectButtonBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await selectButton.click();
    await page.getByRole('row').filter({ hasText: 'Carry One' }).getByRole('button', { name: 'Remove Carry One from squad' }).click();
    const mobileActions = page.getByRole('region', { name: 'Mobile transfer actions' });
    await expect(mobileActions).toBeVisible();
    await expect(mobileActions.getByRole('button', { name: 'Role mismatch' })).toBeDisabled();
    expect(transferRequestCount).toBe(0);
  });

  test('mobile squad-building action adds selected players from the sticky bar', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/api/fantasy/transfer-context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 50,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: [],
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [{
            id: 9,
            name: 'New Carry',
            in_game_name: 'New Carry',
            primary_role: 'Carry',
            current_price: 10,
            recent_points: 15,
            profile_image_url: null,
            professional_teams: { name: 'Team I' },
          }],
          total: 1,
        }),
      });
    });
    await page.route('**/api/fantasy/squad/add', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ budget: 40, squadSize: 1, squadMaxSize: 8 }),
      });
    });
    await signIn(page);

    await page.goto('/transfers');
    const newCarryRow = page.getByRole('row').filter({ hasText: 'New Carry' });
    await newCarryRow.getByRole('button', { name: 'Select New Carry' }).click();
    const mobileActions = page.getByRole('region', { name: 'Mobile transfer actions' });
    await expect(mobileActions).toBeVisible();
    await mobileActions.getByRole('button', { name: 'Add 1 player' }).click();

    await expect(page.getByText('Squad Updated')).toBeVisible();
    await expect(mobileActions).toHaveCount(0);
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

  test('Settings overview status cards are keyboard operable', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);
    await page.goto('/settings');

    const profileCard = page.getByRole('button', { name: 'Open Profile identity' });
    await expect(profileCard).toBeVisible();
    await profileCard.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/settings\?section=profile$/);
    await expect(page.getByRole('textbox', { name: 'Display name' })).toBeVisible();
  });

  test('Profile and Settings share regional readiness and account navigation', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/user/profile', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            profile: {
              username: 'test-manager',
              display_name: 'Test Manager',
              email: e2eManager.email,
              bio: 'A fantasy manager',
              country_code: 'US',
              timezone: 'America/New_York',
              created_at: '2025-01-01T00:00:00.000Z',
              member_since: '2025-01-01T00:00:00.000Z',
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await signIn(page);
    await page.goto('/profile');

    const regionalHealth = page.getByText('Regional settings', { exact: true }).locator('..');
    await expect(regionalHealth).toContainText('Ready');
    await page.getByTitle('Edit country in account settings').click();
    await expect(page).toHaveURL('/settings?section=account');
    await expect(page.getByRole('heading', { name: 'Account details' })).toBeVisible();

    await page.getByRole('link', { name: 'View profile' }).click();
    await expect(page).toHaveURL('/profile');
    await page.getByTitle('Edit timezone in account settings').click();
    await expect(page).toHaveURL('/settings?section=account');

    await page.goto('/settings');
    await expect(page.getByRole('button', { name: 'Open Regional settings' })).toContainText('Configured');
  });

  test('league detail and nested dialogs support keyboard focus and Escape', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await page.route('**/api/leagues', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          leagues: [{
            id: 21,
            name: 'Keyboard Cup',
            type: 'h2h',
            privacyLevel: 'private',
            description: 'Keyboard accessibility test league',
            maxParticipants: 10,
            currentParticipants: 2,
            inviteCode: 'KEYBOARD',
            standings: [{
              userId: 'rival-id',
              manager: 'Rival Manager',
              username: 'rival-manager',
              points: 120,
              gwPoints: 20,
              rank: 1,
              wins: 3,
              losses: 1,
              draws: 0,
              form: [],
            }],
            fixtures: [{
              id: 31,
              gameweekId: 4,
              home: 'Rival Manager',
              away: 'E2E Manager',
              homePoints: 0,
              awayPoints: 0,
              winnerId: null,
              isBye: false,
            }],
          }],
          lastRecalculatedAt: null,
        }),
      });
    });
    await page.route('**/api/leagues/21/activity', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ activities: [] }),
      });
    });
    await signIn(page);
    await page.goto('/leagues');
    await page.getByRole('button', { name: /Head-to-Head/ }).click();

    const leagueCard = page.getByRole('button', { name: 'View Keyboard Cup details' });
    await leagueCard.click();
    const leagueDialog = page.getByRole('dialog', { name: 'Keyboard Cup' });
    await expect(leagueDialog.getByRole('button', { name: 'Close league details' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(leagueDialog).toHaveCount(0);
    await expect(leagueCard).toBeFocused();

    await leagueCard.click();
    const managerButton = page.getByRole('button', { name: 'View Rival Manager details' }).last();
    await managerButton.click();
    const managerDialog = page.getByRole('dialog', { name: 'Rival Manager' });
    await expect(managerDialog.getByRole('button', { name: 'Close manager details' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(managerDialog).toHaveCount(0);
    await expect(leagueDialog).toBeVisible();
    await expect(managerButton).toBeFocused();

    const fixtureButton = leagueDialog.getByRole('button', { name: /View Rival Manager versus E2E Manager/ });
    await fixtureButton.click();
    const fixtureDialog = page.getByRole('dialog', { name: 'Head-to-Head Matchup' });
    await expect(fixtureDialog.getByRole('button', { name: 'Close fixture details' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(fixtureDialog).toHaveCount(0);
    await expect(fixtureButton).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(leagueDialog).toHaveCount(0);
    await expect(leagueCard).toBeFocused();
  });

  test('high-use pages fit a phone viewport without horizontal page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFallbacks(page);
    await installManagerShellMocks(page);
    await signIn(page);

    for (const route of ['/dashboard', '/transfers', '/lineups', '/matches', '/notifications']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      const pageFitsViewport = await page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      expect(pageFitsViewport, `${route} should not create horizontal page overflow`).toBe(true);
    }
  });
});

test.describe('admin UI', () => {
  test('mobile admin drawer traps focus, closes with Escape, and restores focus', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    await signIn(page);
    await page.goto('/admin/dashboard');

    const openButton = page.getByRole('button', { name: 'Open admin navigation' });
    await openButton.click();
    const drawer = page.locator('[aria-label="Mobile admin navigation"]');
    await expect(page.getByRole('dialog', { name: 'Mobile admin navigation' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Close admin navigation' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveAttribute('aria-hidden', 'true');
    await expect(openButton).toBeFocused();
  });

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
    await page.route('**/api/user/theme', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ theme: 'light' }),
      });
    });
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
    const titleColor = await page.getByText('Dashboard layout issue').evaluate(
      (element) => getComputedStyle(element).color,
    );
    const severityColor = await page.getByText('Medium impact').evaluate(
      (element) => getComputedStyle(element).color,
    );
    expect(titleColor).not.toBe('rgb(255, 255, 255)');
    expect(severityColor).not.toBe('rgb(255, 255, 255)');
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

  test('admin scoring edits save on blur and reject empty numeric values', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    const updates: Array<{ value?: number }> = [];
    await page.route('**/api/admin/scoring/rules', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{
          version: 1,
          is_published: false,
          rules: [{ id: 1, season_id: 1, rule_name: 'Kill Points', rule_key: 'kill_points', value: 1.5, is_enabled: true }],
        }]),
      });
    });
    await page.route('**/api/admin/scoring/rules/1', async (route) => {
      updates.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto('/admin/scoring');

    const valueInput = page.getByRole('spinbutton', { name: 'Rule value: Kill Points' });
    await expect(valueInput).toHaveValue('1.5');
    await valueInput.fill('10.25');
    expect(updates).toHaveLength(0);
    await valueInput.press('Enter');
    await expect.poll(() => updates).toEqual([{ value: 10.25 }]);

    await valueInput.fill('');
    await valueInput.press('Enter');
    await expect(page.locator('#scoring-rule-error-1')).toContainText('Enter a valid numeric value.');
    expect(updates).toHaveLength(1);

    const rulesTable = page.getByRole('table').last();
    const scrollLayout = await rulesTable.evaluate((table) => ({
      clientWidth: table.parentElement?.clientWidth ?? 0,
      scrollWidth: table.parentElement?.scrollWidth ?? 0,
    }));
    expect(scrollLayout.scrollWidth).toBeGreaterThan(scrollLayout.clientWidth);
  });

  test('admin season status changes require confirmation and show server errors', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    let statusUpdates = 0;
    await page.route('**/api/admin/settings', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            seasons: [{ id: 1, name: 'Test Season', status: 'planning', start_date: null, end_date: null }],
            gameweeks: [],
          }),
        });
        return;
      }
      statusUpdates += 1;
      if (statusUpdates > 1) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        return;
      }
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Season status is locked.' }),
      });
    });
    await signIn(page);
    await page.goto('/admin/seasons');

    await page.getByRole('button', { name: 'Change status for Test Season' }).click();
    const confirmation = page.getByRole('dialog', { name: 'Confirm season status change' });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    expect(statusUpdates).toBe(0);

    await page.getByRole('button', { name: 'Change status for Test Season' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm status change' }).click();
    await expect(confirmation.getByRole('alert')).toContainText('Season status is locked.');
    expect(statusUpdates).toBe(1);

    await confirmation.getByRole('button', { name: 'Confirm status change' }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Test Season' }).locator('..').getByText('Active', { exact: true })).toBeVisible();
    expect(statusUpdates).toBe(2);
  });

  test('admin team save failures are visible in the editor', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    await page.route('**/api/teams?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [{
            id: 1,
            name: 'Test Team',
            slug: 'test-team',
            tag: 'TT',
            region: 'Global',
            logo_url: '',
            data_provider_id: 'test',
            created_at: '2025-01-01T00:00:00.000Z',
            updated_at: '2025-01-01T00:00:00.000Z',
          }],
        }),
      });
    });
    await page.route('**/api/teams/1', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Team update rejected.' }),
      });
    });
    await signIn(page);
    await page.goto('/admin/teams');
    await page.getByRole('button', { name: 'Manage', exact: true }).click();
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Team update rejected.');
  });

  test('admin gameweek controls and user details tabs fit narrow screens', async ({ page }) => {
    await installFallbacks(page);
    await installManagerShellMocks(page, { role: 'admin' });
    await page.setViewportSize({ width: 320, height: 844 });
    await page.route('**/api/gameweeks', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          gameweeks: [{
            id: 1,
            gameweek_number: 1,
            status: 'active',
            start_date: null,
            end_date: null,
            deadline: null,
            match_count: 0,
            top_scorer: null,
          }],
        }),
      });
    });
    await page.route('**/api/admin/users?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          users: [{
            id: 'target-user',
            username: 'target-user',
            display_name: 'Target User',
            avatar_url: null,
            bio: null,
            country_code: 'US',
            role: 'user',
            is_premium: false,
            subscription_tier: 'free',
            created_at: '2025-01-01T00:00:00.000Z',
            email: null,
            fantasy_team: null,
            leagues_count: 0,
            reports_count: 0,
          }],
          total: 1,
        }),
      });
    });
    await page.route('**/api/admin/users/target-user', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'target-user',
            username: 'target-user',
            display_name: 'Target User',
            avatar_url: null,
            bio: null,
            country_code: 'US',
            timezone: 'UTC',
            theme_preference: 'dark',
            banner_theme: null,
            email_notifications: false,
            push_notifications: false,
            live_squad_match_notifications: false,
            match_data_processed_notifications: false,
            fantasy_points_calculated_notifications: false,
            role: 'user',
            is_premium: false,
            subscription_tier: 'free',
            created_at: '2025-01-01T00:00:00.000Z',
            updated_at: '2025-01-01T00:00:00.000Z',
            email: null,
            email_confirmed_at: null,
            last_sign_in_at: null,
          },
          fantasy_seasons: [],
          league_memberships: [],
          created_leagues: [],
          issue_reports: [],
          audit_logs: [],
        }),
      });
    });
    await signIn(page);
    await page.goto('/admin/gameweeks');
    for (const name of ['Details', 'Close', 'Lock']) {
      const box = await page.getByRole('button', { name, exact: true }).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    }

    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Inspect' }).click();
    const dialog = page.getByRole('dialog', { name: 'Target User' });
    await expect(dialog).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox).not.toBeNull();
    expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(320);
    const tabs = page.getByTestId('admin-user-detail-tabs');
    const tabLayout = await tabs.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(tabLayout.scrollWidth).toBeGreaterThan(tabLayout.clientWidth);
  });
});

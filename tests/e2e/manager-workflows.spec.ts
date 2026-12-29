import { expect, type Page, test } from '@playwright/test';
import { e2eManager, installMockSignIn } from './helpers/auth';

type Player = {
  id: number;
  name: string;
  in_game_name: string;
  primary_role: string;
  current_price: number;
  recent_points: number;
  gameweek_points: number;
  profile_image_url: null;
  professional_teams: { name: string };
};

const players: Player[] = [
  { id: 1, name: 'Carry One', in_game_name: 'Carry One', primary_role: 'Carry', current_price: 10, recent_points: 20, gameweek_points: 12, profile_image_url: null, professional_teams: { name: 'Team A' } },
  { id: 2, name: 'Mid One', in_game_name: 'Mid One', primary_role: 'Mid', current_price: 9, recent_points: 18, gameweek_points: 11, profile_image_url: null, professional_teams: { name: 'Team B' } },
  { id: 3, name: 'Offlane One', in_game_name: 'Offlane One', primary_role: 'Offlane', current_price: 8, recent_points: 16, gameweek_points: 10, profile_image_url: null, professional_teams: { name: 'Team C' } },
  { id: 4, name: 'Support One', in_game_name: 'Support One', primary_role: 'Support', current_price: 7, recent_points: 15, gameweek_points: 9, profile_image_url: null, professional_teams: { name: 'Team D' } },
  { id: 5, name: 'Hard Support One', in_game_name: 'Hard Support One', primary_role: 'Hard Support', current_price: 6, recent_points: 14, gameweek_points: 8, profile_image_url: null, professional_teams: { name: 'Team E' } },
  { id: 6, name: 'Carry Two', in_game_name: 'Carry Two', primary_role: 'Carry', current_price: 5, recent_points: 13, gameweek_points: 7, profile_image_url: null, professional_teams: { name: 'Team F' } },
  { id: 7, name: 'Mid Two', in_game_name: 'Mid Two', primary_role: 'Mid', current_price: 4, recent_points: 12, gameweek_points: 6, profile_image_url: null, professional_teams: { name: 'Team G' } },
  { id: 8, name: 'Offlane Two', in_game_name: 'Offlane Two', primary_role: 'Offlane', current_price: 3, recent_points: 11, gameweek_points: 5, profile_image_url: null, professional_teams: { name: 'Team H' } },
  { id: 9, name: 'New Carry', in_game_name: 'New Carry', primary_role: 'Carry', current_price: 12, recent_points: 25, gameweek_points: 15, profile_image_url: null, professional_teams: { name: 'Team I' } },
];

async function installFallbackRoutes(page: Page) {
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
        totalPoints: 0,
        globalRank: 1,
        freeTransfers: 2,
        gameweek: null,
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
  await page.route('**/api/data/freshness?*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, lastUpdated: new Date().toISOString(), freshness: 'fresh' }),
    });
  });
  await page.route('**/api/matches?*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ matches: [], pagination: { page: 1, limit: 6, total: 0, totalPages: 1 } }),
    });
  });
}

async function signIn(page: Page) {
  await installMockSignIn(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill(e2eManager.email);
  await page.getByRole('textbox', { name: 'Password' }).fill('E2E-only-password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

function lineupContext(isLocked = false, targetGameweekId = 12, withinTwoHours = false) {
  const isPlanningAhead = targetGameweekId === 13;
  const activeDeadline = isLocked
    ? '2026-10-01T12:00:00.000Z'
    : targetGameweekId === 12 && withinTwoHours
      ? new Date(Date.now() + 60 * 60 * 1000).toISOString()
      : '2026-11-01T12:00:00.000Z';
  const upcomingDeadline = targetGameweekId === 13 && withinTwoHours
    ? new Date(Date.now() + 60 * 60 * 1000).toISOString()
    : '2026-11-08T12:00:00.000Z';
  return {
    fantasySeasonId: 1,
    gameweek: {
      id: targetGameweekId,
      gameweekNumber: targetGameweekId,
      status: isPlanningAhead ? 'upcoming' : 'active',
      deadline: isPlanningAhead ? upcomingDeadline : activeDeadline,
      isLocked,
      hasUpcoming: true,
    },
    defaultGameweekId: 12,
    availableGameweeks: [
      { id: 12, gameweekNumber: 12, status: 'active', deadline: activeDeadline, isLocked },
      { id: 13, gameweekNumber: 13, status: 'upcoming', deadline: upcomingDeadline, isLocked: false },
    ],
    lineup: [],
    ownedPlayers: players.slice(0, 8),
    chips: {
      tripleCaptainUsed: false,
      tripleCaptainGameweekId: null,
      benchBoostUsed: false,
      benchBoostGameweekId: null,
    },
  };
}

function completeLineup() {
  const slots = ['carry', 'mid', 'offlane', 'support', 'hard_support'];
  return players.slice(0, 5).map((player, index) => ({
    slot: slots[index],
    player_id: player.id,
    is_starter: true,
    is_captain: player.id === 4,
    is_vice_captain: player.id === 5,
    professional_players: {
      ...player,
      last_gw_points: player.gameweek_points,
      form_trend: 'flat',
    },
  }));
}

test.describe('manager fantasy workflows', () => {
  test('keeps lineup load failures distinct from an empty squad and retries context', async ({ page }) => {
    let contextRequests = 0;
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      contextRequests += 1;
      if (contextRequests === 1) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Test lineup context failure' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...lineupContext(), ownedPlayers: [], lineup: [] }),
      });
    });
    await signIn(page);
    await page.goto('/lineups');

    await expect(page.getByText('Test lineup context failure', { exact: true })).toBeVisible();
    await expect(page.getByText('Your lineup starts with a squad')).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('Your lineup starts with a squad')).toBeVisible();
    expect(contextRequests).toBeGreaterThanOrEqual(2);
  });

  test('preserves the last loaded lineup when another gameweek fails to load', async ({ page }) => {
    const requestedGameweeks: number[] = [];
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      const requestedGameweekId = Number(new URL(route.request().url()).searchParams.get('gameweekId') || 12);
      requestedGameweeks.push(requestedGameweekId);
      if (requestedGameweekId === 13 && requestedGameweeks.filter((id) => id === 13).length === 1) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Test upcoming gameweek failure' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...lineupContext(false, requestedGameweekId),
          lineup: requestedGameweekId === 12 ? completeLineup() : [],
        }),
      });
    });
    await signIn(page);
    await page.goto('/lineups');
    await expect(page.locator('#lineup-gameweek')).toHaveValue('12');
    await page.locator('#lineup-gameweek').selectOption('13');

    await expect(page.getByText('Test upcoming gameweek failure', { exact: true })).toBeVisible();
    await expect(page.locator('#lineup-gameweek')).toHaveValue('12');
    await expect(page.getByLabel('Captain · 2x points')).toHaveValue('4');
    await expect(page.getByText('Your last successfully loaded lineup is still shown.')).toBeVisible();

    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.locator('#lineup-gameweek')).toHaveValue('13');
    await expect(page.getByText('Test upcoming gameweek failure', { exact: true })).toHaveCount(0);
    expect(requestedGameweeks).toEqual([12, 13, 13]);
  });

  test('keeps squad load failures distinct from an empty squad and retries context', async ({ page }) => {
    let contextRequests = 0;
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context', async (route) => {
      contextRequests += 1;
      if (contextRequests === 1) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Test squad context failure' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...lineupContext(), ownedPlayers: [], lineup: [] }),
      });
    });
    await signIn(page);
    await page.goto('/squads');

    await expect(page.getByText('Test squad context failure', { exact: true })).toBeVisible();
    await expect(page.getByText('Your squad is currently empty')).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('Your squad is currently empty')).toBeVisible();
    expect(contextRequests).toBeGreaterThanOrEqual(2);
  });

  test('keeps mobile pitch support slots in bounds and labels the suggested lineup preview', async ({ page }) => {
    await installFallbackRoutes(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.route('**/api/fantasy/context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...lineupContext(), lineup: [], ownedPlayers: players.slice(0, 8) }),
      });
    });
    await signIn(page);
    await page.goto('/squads');

    await expect(page.getByText('5/5 · Suggested preview')).toBeVisible();
    const supportLane = page.getByTestId('squad-pitch-support-lane');
    const supportSlots = supportLane.locator(':scope > *');
    await expect(supportSlots).toHaveCount(2);
    const firstSlot = await supportSlots.nth(0).boundingBox();
    const secondSlot = await supportSlots.nth(1).boundingBox();
    expect(firstSlot).not.toBeNull();
    expect(secondSlot).not.toBeNull();
    expect((firstSlot?.y ?? 0) + (firstSlot?.height ?? 0)).toBeLessThanOrEqual(secondSlot?.y ?? 0);
    expect(await supportLane.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  });

  test('shows the actual number of starters for an incomplete saved lineup', async ({ page }) => {
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...lineupContext(),
          lineup: [
            { slot: 'carry', player_id: 1, is_starter: true, is_captain: false, is_vice_captain: false },
            { slot: 'mid', player_id: 2, is_starter: true, is_captain: false, is_vice_captain: false },
          ],
        }),
      });
    });
    await signIn(page);
    await page.goto('/squads');

    await expect(page.getByText('2/5 Starters on Pitch')).toBeVisible();
  });

  test('retries planner context failures without presenting a zero-player squad', async ({ page }) => {
    let contextRequests = 0;
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context', async (route) => {
      contextRequests += 1;
      if (contextRequests <= 2) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Test planner context failure' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...lineupContext(), ownedPlayers: [], lineup: [] }),
      });
    });
    await signIn(page);
    await page.goto('/gameweeks/planner');

    await expect(page.getByText('Test planner context failure', { exact: true })).toBeVisible();
    await expect(page.getByText('0 players')).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('0 players')).toBeVisible();
    expect(contextRequests).toBeGreaterThanOrEqual(3);
  });

  test('keeps the selected gameweek through squad, planner, and lineup navigation', async ({ page }) => {
    const requestedContextIds: string[] = [];
    const requestedFixtureUrls: string[] = [];
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      const requestedGameweekId = new URL(route.request().url()).searchParams.get('gameweekId') ?? '';
      requestedContextIds.push(requestedGameweekId);
      const gameweekId = Number(requestedGameweekId) || 12;
      const context = lineupContext(false, gameweekId);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...context,
          ownedPlayers: context.ownedPlayers.map((player, index) => ({
            ...player,
            professional_teams: {
              ...player.professional_teams,
              id: 10 + index,
              slug: `team-${10 + index}`,
            },
          })),
        }),
      });
    });
    await page.route('**/api/matches?*', async (route) => {
      requestedFixtureUrls.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ matches: [], pagination: { totalPages: 1 } }),
      });
    });
    await signIn(page);

    await page.goto('/squads');
    const squadLineupLink = page.getByRole('link', { name: 'Edit Lineup' });
    await expect(squadLineupLink).toHaveAttribute('href', '/lineups?gameweekId=12');
    await squadLineupLink.click();
    await expect(page.locator('#lineup-gameweek')).toHaveValue('12');

    await page.goto('/gameweeks/planner?gameweekId=13');
    await expect(page.getByRole('heading', { name: 'Gameweek 13' })).toBeVisible();
    await expect(page.getByText('No upcoming fixtures')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Set lineup' })).toHaveAttribute('href', '/lineups?gameweekId=13');
    expect(requestedContextIds.slice(-1)[0]).toBe('13');
    expect(requestedFixtureUrls).toEqual(
      expect.arrayContaining([expect.stringContaining('gameweekId=13')]),
    );

    await page.getByRole('link', { name: 'Set lineup' }).click();
    await expect(page.locator('#lineup-gameweek')).toHaveValue('13');
    expect(requestedContextIds.slice(-1)[0]).toBe('13');
  });

  test('shows gameweek numbers and unavailable status correctly in player detail modals', async ({ page }) => {
    const detailFor = (player: Player) => ({
      ...player,
      availability_status: 'injured',
      performances: [{
        id: 101,
        gameweek_id: 42,
        gameweeks: { gameweek_number: 2 },
        kills: 4,
        deaths: 1,
        assists: 6,
        gold_per_minute: 500,
        experience_per_minute: 600,
        fantasy_points_breakdown: { total_points: 8 },
      }],
    });
    await installFallbackRoutes(page);
    await page.setViewportSize({ width: 320, height: 812 });
    await page.route('**/api/fantasy/context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...lineupContext(), lineup: [], ownedPlayers: players.slice(0, 8) }),
      });
    });
    await page.route('**/api/players/1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ player: detailFor(players[0]) }),
      });
    });
    await page.route('**/api/fantasy/transfer-context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 20,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: players.slice(0, 8).map((player) => player.id),
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      const url = new URL(route.request().url());
      const data = url.searchParams.has('ids') ? players.slice(0, 8) : players;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data, total: data.length }),
      });
    });
    await page.route('**/api/players/9', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ player: detailFor(players[8]) }),
      });
    });
    await signIn(page);

    await page.goto('/squads');
    await page.getByRole('button', { name: /Carry One/ }).click();
    const squadDialog = page.getByRole('dialog', { name: 'Carry One' });
    await expect(squadDialog.getByText('injured', { exact: true })).toHaveClass(/text-rose-700/);
    await expect(squadDialog.getByText('GW 2', { exact: true })).toBeVisible();
    await expect(squadDialog.getByText('GW 42', { exact: true })).toHaveCount(0);

    await page.goto('/transfers');
    await page.getByRole('button', { name: 'View New Carry details' }).click();
    const transferDialog = page.getByRole('dialog', { name: 'New Carry' });
    const transferStatus = transferDialog.getByText('injured', { exact: true }).first();
    await expect(transferStatus).toHaveClass(/text-rose-700/);
    await expect(transferDialog.getByText('GW 2', { exact: true })).toBeVisible();
    await expect(transferDialog.getByText('GW 42', { exact: true })).toHaveCount(0);
    const historyTable = transferDialog.getByRole('table');
    const historyScroller = historyTable.locator('xpath=..');
    await expect(historyScroller).toHaveClass(/overflow-x-auto/);
    expect(await historyScroller.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  });

  test('blocks transfer actions on context failure and retries only transfer context', async ({ page }) => {
    let contextRequests = 0;
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/transfer-context', async (route) => {
      contextRequests += 1;
      if (contextRequests <= 2) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Test transfer context failure' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 20,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: [],
          ownedPlayers: [],
          ownedPlayerCosts: [],
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [], total: 0 }),
      });
    });
    await signIn(page);
    await page.goto('/transfers');

    await expect(page.getByText('Test transfer context failure', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Wildcard' })).toHaveCount(0);
    await expect(page.getByText('Build Your Squad')).toHaveCount(0);
    await expect(page.getByText('No players found matching your criteria.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('button', { name: 'Play Wildcard' })).toBeVisible();
    expect(contextRequests).toBeGreaterThanOrEqual(3);
  });

  test('shows market request failures separately from empty search results and retries the market', async ({ page }) => {
    let marketRequests = 0;
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/transfer-context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 20,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: [],
          ownedPlayers: [],
          ownedPlayerCosts: [],
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      marketRequests += 1;
      if (marketRequests === 1) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Test market failure' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [], total: 0 }),
      });
    });
    await signIn(page);
    await page.goto('/transfers');

    await expect(page.getByText('Test market failure', { exact: true })).toBeVisible();
    await expect(page.getByText('No players found matching your criteria.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('No players found matching your criteria.')).toBeVisible();
    expect(marketRequests).toBe(2);
  });

  test('swaps occupied lineup slots and preserves captain assignments when saving', async ({ page }) => {
    const savedLineup: { gameweekId?: number; lineup?: unknown[] } = {};
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      const requestedGameweekId = Number(new URL(route.request().url()).searchParams.get('gameweekId') || 12);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(lineupContext(false, requestedGameweekId, true)),
      });
    });
    await page.route('**/api/fantasy/lineup', async (route) => {
      if (route.request().method() !== 'PUT') {
        await route.fulfill({ status: 405, body: 'Method not allowed' });
        return;
      }
      Object.assign(savedLineup, route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
    });
    await signIn(page);

    await page.goto('/lineups');
    await expect(page.getByRole('button', { name: 'Save Lineup' })).toBeDisabled();
    await page.locator('#lineup-gameweek').selectOption('13');
    await expect(page.getByText('Planning ahead · this lineup is saved separately for Gameweek 13.')).toBeVisible();
    await page.locator('#lineup-carry').selectOption('1');
    await page.locator('#lineup-support').selectOption('4');
    await page.locator('#lineup-hard_support').selectOption('5');
    await page.locator('#lineup-mid').selectOption('2');
    await page.locator('#lineup-offlane').selectOption('3');
    await page.getByLabel('Captain · 2x points').selectOption('4');
    await page.getByLabel('Vice-Captain · backup').selectOption('5');
    await page.locator('#lineup-hard_support').selectOption('4');
    await expect(page.locator('#lineup-support')).toHaveValue('5');
    await expect(page.locator('#lineup-hard_support')).toHaveValue('4');
    await expect(page.getByLabel('Captain · 2x points')).toHaveValue('4');
    await expect(page.getByLabel('Vice-Captain · backup')).toHaveValue('5');
    await expect(page.locator('#lineup-support option[value="4"]')).toContainText('Currently in hard support');
    await expect(page.getByLabel('Captain', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Vice-captain', { exact: true })).toBeVisible();

    await page.locator('#lineup-bench_1').selectOption('4');
    await expect(page.getByText('Leadership Assignment Needs Review')).toBeVisible();
    await expect(page.getByLabel('Captain · 2x points')).toHaveValue('');
    await page.locator('#lineup-hard_support').selectOption('4');
    await page.getByLabel('Captain · 2x points').selectOption('4');

    await expect(page.getByText('Unsaved changes')).toBeVisible();
    await page.getByRole('button', { name: 'Save Lineup' }).click();

    const deadlineDialog = page.getByRole('dialog', { name: 'Deadline approaching' });
    await expect(deadlineDialog).toBeVisible();
    await expect(deadlineDialog.getByText(/Deadline is in .* for Gameweek 13/)).toBeVisible();
    expect(savedLineup.gameweekId).toBeUndefined();
    await deadlineDialog.getByRole('button', { name: 'Keep Editing' }).click();
    await expect(deadlineDialog).toBeHidden();
    expect(savedLineup.gameweekId).toBeUndefined();
    await page.getByRole('button', { name: 'Save Lineup' }).click();
    await expect(deadlineDialog).toBeVisible();
    await deadlineDialog.getByRole('button', { name: 'Save Lineup' }).click();

    await expect(page.getByText('Lineup Saved')).toBeVisible();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    expect(savedLineup.gameweekId).toBe(13);
    expect(savedLineup.lineup).toEqual(expect.arrayContaining([
      expect.objectContaining({ playerId: 4, slot: 'hard_support', isCaptain: true, isViceCaptain: false }),
      expect.objectContaining({ playerId: 5, slot: 'support', isCaptain: false, isViceCaptain: true }),
      expect.objectContaining({ playerId: 1, slot: 'carry', isCaptain: false, isViceCaptain: false }),
      expect.objectContaining({ playerId: 3, slot: 'offlane' }),
      expect.objectContaining({ playerId: 2, slot: 'mid' }),
    ]));
  });

  test('confirms before discarding unsaved lineup changes when switching gameweeks', async ({ page }) => {
    const requestedGameweeks: number[] = [];
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      const requestedGameweekId = Number(new URL(route.request().url()).searchParams.get('gameweekId') || 12);
      requestedGameweeks.push(requestedGameweekId);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...lineupContext(false, requestedGameweekId, true),
          lineup: requestedGameweekId === 12 ? completeLineup() : [],
        }),
      });
    });
    await signIn(page);

    await page.goto('/lineups');
    await expect(page.getByLabel('Captain · 2x points')).toHaveValue('4');
    await page.getByLabel('Captain · 2x points').selectOption('1');
    await expect(page.getByText('Unsaved changes')).toBeVisible();

    const gameweekSelector = page.locator('#lineup-gameweek');
    await gameweekSelector.selectOption('13');
    const confirmation = page.getByRole('alertdialog', { name: 'Unsaved lineup changes' });
    await expect(confirmation).toBeVisible();
    expect(requestedGameweeks).toEqual([12]);

    await confirmation.getByRole('button', { name: 'Keep Editing' }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(gameweekSelector).toHaveValue('12');
    await expect(page.getByText('Unsaved changes')).toBeVisible();

    await gameweekSelector.selectOption('13');
    await page.getByRole('alertdialog', { name: 'Unsaved lineup changes' })
      .getByRole('button', { name: 'Discard and Switch' }).click();
    await expect(gameweekSelector).toHaveValue('13');
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    expect(requestedGameweeks).toEqual([12, 13]);
  });

  test('makes lineup chip confirmation keyboard accessible', async ({ page }) => {
    let activationRequestCount = 0;
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(lineupContext()),
      });
    });
    await page.route('**/api/fantasy/triple-captain', async (route) => {
      activationRequestCount += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
    });
    await signIn(page);
    await page.goto('/lineups');

    const playChipButton = page.getByRole('button', { name: 'Play Chip' }).first();
    await playChipButton.click();
    const dialog = page.getByRole('dialog', { name: 'Activate Triple Captain' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(dialog).toHaveCount(0);
    await expect(playChipButton).toBeFocused();
    expect(activationRequestCount).toBe(0);
  });

  test('shows an error and keeps the lineup editable when the save request fails', async ({ page }) => {
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(lineupContext(false, 13, true)),
      });
    });
    await page.route('**/api/fantasy/lineup', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Test lineup save failure' }),
      });
    });
    await signIn(page);

    await page.goto('/lineups');
    await page.locator('#lineup-gameweek').selectOption('13');
    await page.locator('#lineup-carry').selectOption('1');
    await page.locator('#lineup-mid').selectOption('2');
    await page.locator('#lineup-offlane').selectOption('3');
    await page.locator('#lineup-support').selectOption('4');
    await page.locator('#lineup-hard_support').selectOption('5');
    await page.getByLabel('Captain · 2x points').selectOption('1');
    await page.getByLabel('Vice-Captain · backup').selectOption('2');
    await page.getByRole('button', { name: 'Save Lineup' }).click();
    await page.getByRole('dialog', { name: 'Deadline approaching' })
      .getByRole('button', { name: 'Save Lineup' }).click();

    await expect(page.getByText('Lineup Not Saved')).toBeVisible();
    await expect(page.getByText('Test lineup save failure')).toBeVisible();
    await expect(page.locator('#lineup-carry')).toBeEnabled();
    await expect(page.getByText('Lineup Saved')).toHaveCount(0);
  });

  test('keeps lineup editing disabled after the gameweek deadline', async ({ page }) => {
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/context*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(lineupContext(true)) });
    });
    await signIn(page);

    await page.goto('/lineups');

    await expect(page.getByText('Lineup locked for Gameweek 12')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lineup Locked' })).toBeDisabled();
    await expect(page.locator('#lineup-carry')).toBeDisabled();
  });

  test('requires confirmation before activating the season Wildcard', async ({ page }) => {
    await installFallbackRoutes(page);
    const ownedPlayers = players.slice(0, 8).map((player) => ({
      ...player,
      availability_status: 'available',
      availability_reason: null,
    }));
    let wildcardRequestCount = 0;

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
          ownedPlayerCosts: ownedPlayers.map((player) => ({ playerId: player.id, cost: player.current_price })),
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: players, total: players.length }),
      });
    });
    await page.route('**/api/fantasy/wildcard', async (route) => {
      wildcardRequestCount += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ gameweekNumber: 12 }),
      });
    });

    await signIn(page);
    await page.goto('/transfers');

    const squadPanel = page.locator('section').filter({ hasText: 'Your Squad' });
    await expect(squadPanel.getByRole('button', { name: /Carry One/ })).toBeVisible();
    const playWildcardButton = page.getByRole('button', { name: 'Play Wildcard' });
    await playWildcardButton.click();
    const confirmation = page.getByRole('alertdialog', { name: 'Confirm Wildcard Activation' });
    await expect(confirmation).toBeVisible();
    await expect(confirmation.getByText(/once-per-season chip/i)).toBeVisible();
    expect(wildcardRequestCount).toBe(0);

    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(playWildcardButton).toBeFocused();
    expect(wildcardRequestCount).toBe(0);

    await playWildcardButton.click();
    await page.getByRole('alertdialog', { name: 'Confirm Wildcard Activation' })
      .getByRole('button', { name: 'Confirm Wildcard' }).click();

    await expect(page.getByText('Wildcard Played')).toBeVisible();
    await expect(page.getByText('Wildcard used in Gameweek 12.')).toBeVisible();
    expect(wildcardRequestCount).toBe(1);
  });

  test('completes a role-matched player transfer and updates the budget and transfer count', async ({ page }) => {
    let transferRequest: { fantasySeasonId?: number; transfersIn?: number[]; transfersOut?: number[] } | null = null;
    let ownedDetailsResolved = false;
    await page.setViewportSize({ width: 390, height: 844 });
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/transfer-context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 20,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: players.slice(0, 8).map((player) => player.id),
          ownedPlayers: players.slice(0, 8),
        }),
      });
    });
    await page.route('**/api/players?ids=1,2,3,4,5,6,7,8&show_all=true', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      ownedDetailsResolved = true;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: players.slice(0, 8) }) });
    });
    await page.route('**/api/players?limit=20&offset=0&sort=price&desc=true', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: players, total: players.length }) });
    });
    await page.route('**/api/fantasy/transfer', async (route) => {
      transferRequest = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ budget: 18, free_transfers_remaining: 1 }),
      });
    });
    await signIn(page);

    await page.goto('/transfers');
    const squadPanel = page.locator('section').filter({ hasText: 'Your Squad' });
    await expect(squadPanel.getByText('Carry One', { exact: true })).toBeVisible({ timeout: 1000 });
    expect(ownedDetailsResolved).toBe(false);

    const newCarryRow = page.getByRole('row').filter({ hasText: 'New Carry' });
    const ownedCarryRow = page.getByRole('row').filter({ hasText: 'Carry One' });
    await newCarryRow.getByRole('button', { name: 'Select New Carry' }).click();
    await ownedCarryRow.getByRole('button', { name: 'Remove Carry One from squad' }).click();
    const mobileActions = page.getByRole('region', { name: 'Mobile transfer actions' });
    await expect(mobileActions).toBeVisible();
    await expect(mobileActions.getByRole('button', { name: 'Confirm Transfer' })).toBeEnabled();
    await page.getByRole('button', { name: 'Confirm Transfer' }).click();

    await expect(page.getByText('Transfer Complete')).toBeVisible();
    await expect(page.getByText('$18.0M')).toBeVisible();
    await expect(page.getByText('Free Transfers').locator('..').getByText('1', { exact: true })).toBeVisible();
    expect(transferRequest).toEqual({ fantasySeasonId: 1, transfersIn: [9], transfersOut: [1] });
  });

  test('transfer market sorting is operable by keyboard', async ({ page }) => {
    await installFallbackRoutes(page);
    await page.route('**/api/fantasy/transfer-context', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fantasySeasonId: 1,
          budget: 20,
          freeTransfers: 2,
          wildcardUsed: false,
          ownedPlayerIds: [],
          ownedPlayers: [],
          ownedPlayerCosts: [],
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: players, total: players.length }),
      });
    });
    await signIn(page);
    await page.goto('/transfers');

    const sortByName = page.getByRole('button', { name: /Sort by player name/ });
    const nameHeader = sortByName.locator('xpath=..');
    await expect(nameHeader).toHaveAttribute('aria-sort', 'none');
    await sortByName.focus();
    await page.keyboard.press('Enter');
    await expect(nameHeader).toHaveAttribute('aria-sort', 'ascending');
  });

  test('loads an off-page Differential Scout player into Trade Review', async ({ page }) => {
    test.skip(
      process.env.NEXT_PUBLIC_PREMIUM_ENABLED !== 'true',
      'Differential Scout is hidden while PREMIUM_ENABLED is false.',
    );
    await installFallbackRoutes(page);
    const ownedPlayers = players.slice(0, 8).map((player) => ({
      ...player,
      availability_status: 'available',
      availability_reason: null,
    }));
    const scoutedPlayer = {
      id: 99,
      name: 'Off-page Carry',
      in_game_name: 'Off-page Carry',
      primary_role: 'Carry',
      current_price: 11,
      recent_points: 18,
      profile_image_url: null,
      availability_status: 'available',
      availability_reason: null,
      professional_teams: { name: 'Team Scout' },
    };
    let scoutedPlayerFetched = false;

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
          ownedPlayerCosts: ownedPlayers.map((player) => ({ playerId: player.id, cost: player.current_price })),
        }),
      });
    });
    await page.route('**/api/players/recommendations', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          recommendations: [{
            id: scoutedPlayer.id,
            name: scoutedPlayer.name,
            in_game_name: scoutedPlayer.in_game_name,
            primary_role: scoutedPlayer.primary_role,
            current_price: scoutedPlayer.current_price,
            ownership_percentage: 2.4,
            recommendation_type: 'differential',
            reason: 'Strong recent scores at low ownership.',
            recent_average_points: 18,
            recent_gameweeks: 3,
          }],
        }),
      });
    });
    await page.route('**/api/players?*', async (route) => {
      const url = new URL(route.request().url());
      const requestedIds = url.searchParams.get('ids');
      if (requestedIds === '99') {
        scoutedPlayerFetched = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [scoutedPlayer], total: 1 }),
        });
        return;
      }
      if (requestedIds) {
        const ids = requestedIds.split(',').map(Number);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: ownedPlayers.filter((player) => ids.includes(player.id)) }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [players[8]], total: 1 }),
      });
    });

    await signIn(page);
    await page.goto('/transfers');

    const squadPanel = page.locator('section').filter({ hasText: 'Your Squad' });
    await squadPanel.getByRole('button', { name: /Carry One/ }).click();
    await page.getByRole('button', { name: /Differential Scout & Recommendations/ }).click();
    await page.getByRole('button', { name: 'Select as Transfer In' }).click();

    await expect.poll(() => scoutedPlayerFetched).toBe(true);
    const tradeReview = page.locator('#trade-review-section');
    await expect(tradeReview.getByText('Off-page Carry', { exact: true })).toBeVisible();
    await expect(tradeReview.getByText('Role match')).toBeVisible();
    await expect(tradeReview.getByRole('button', { name: 'Confirm Transfer' })).toBeEnabled();
  });
});

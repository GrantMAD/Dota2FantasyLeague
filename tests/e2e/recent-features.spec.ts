import { test, expect } from '@playwright/test';

test.describe('recent UI/UX features', () => {
  test('renders branded 404 recovery page for unknown routes', async ({ page }) => {
    const response = await page.goto('/this-route-does-not-exist-e2e');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Home' })).toBeVisible();
  });

  test('displays Break Week badge on gameweeks marked as international break', async ({ page }) => {
    await page.route('**/api/gameweeks**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          gameweeks: [
            {
              id: 99,
              season_id: 2,
              gameweek_number: 5,
              start_date: '2027-02-01T00:00:00.000Z',
              end_date: '2027-02-07T23:59:59.000Z',
              deadline: '2027-02-01T00:00:00.000Z',
              status: 'upcoming',
              is_international_break: true,
              match_count: 0,
              tournaments: [],
              flags: [],
              top_scorer: null,
            },
          ],
        }),
      });
    });

    await page.goto('/gameweeks');
    const gwButton = page.getByRole('button', { name: /GW\s*5/i });
    await expect(gwButton).toBeVisible();
    await gwButton.click();
    await expect(page.getByText('Break Week')).toBeVisible();
  });
});

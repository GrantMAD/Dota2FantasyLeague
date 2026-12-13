import { expect, test } from '@playwright/test';
import { e2eManager, installManagerShellMocks, installMockSignIn } from './helpers/auth';

async function signIn(page: import('@playwright/test').Page) {
  await installMockSignIn(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill(e2eManager.email);
  await page.getByRole('textbox', { name: 'Password' }).fill('E2E-only-password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('dashboard avoids repeating the global gameweek deadline alert', async ({ page }) => {
  await installManagerShellMocks(page);
  await signIn(page);

  await expect(page.locator('header').getByText(/GW7 deadline in/)).toHaveCount(0);
  await expect(page.locator('header').getByRole('link', { name: /Gameweek 7:/ })).toHaveCount(0);
  await expect(page.getByText('Current Gameweek', { exact: true })).toHaveCount(0);

  await page.goto('/transfers');
  await expect(page.locator('header').getByText(/GW7 deadline in/)).toBeVisible();
});

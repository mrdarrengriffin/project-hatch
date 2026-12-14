import { expect, test as setup } from '@playwright/test';
import { OWNER_STATE } from './helpers';

// Generated test values for a throwaway local database: never real credentials.
const email = `owner-${Date.now()}@example.test`;
const password = `e2e-${crypto.randomUUID()}`;

setup('create the owner account and sign in', async ({ page }) => {
  await page.goto('/setup');
  await page.getByLabel('Your name').fill('E2E Owner');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.context().storageState({ path: OWNER_STATE });
});

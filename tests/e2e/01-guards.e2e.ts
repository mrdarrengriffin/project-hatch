import { expect, test } from '@playwright/test';
import { ownerPage } from './helpers';

test('signed out, the KDS and admin send you to sign in', async ({ page }) => {
  await page.goto('/kds');
  await expect(page).toHaveURL(/\/login\?next=%2Fkds$/);
  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();

  await page.goto('/admin/menu');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fmenu$/);

  const api = await page.request.get('/api/kds/orders');
  expect(api.status()).toBe(401);
});

test('signed in as owner, the admin and KDS open', async ({ browser }) => {
  const page = await ownerPage(browser);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible();
  await page.goto('/kds');
  await expect(page.getByText('Live')).toBeVisible();
});

test('ten wrong passwords lock the email for a while', async ({ page }) => {
  const email = `nobody-${Date.now()}@example.test`;
  await page.goto('/login');
  for (let i = 0; i < 10; i++) {
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(`wrong-${i}`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('That email and password don’t match.');
  }
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrong-again');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Too many attempts. Please wait 15 minutes and try again.');
});

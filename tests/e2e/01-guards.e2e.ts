import { expect, test } from '@playwright/test';
import { kdsPage, openKds, ownerPage, staffPage } from './helpers';

test('signed out, the admin sends you to sign in; an unpaired screen goes to pairing', async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await page.goto('/admin/items');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fitems$/);
  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();

  await page.goto('/kds');
  await expect(page).toHaveURL(/\/pair$/);
  expect((await page.request.get('/api/kds/orders')).status()).toBe(401);
});

test('the admin is for people and the KDS for its paired screen: signing in opens one, not the other (D43)', async ({ browser }) => {
  const owner = await ownerPage(browser);
  await owner.goto('/admin');
  await expect(owner.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(owner.getByText(/orders · £/)).toBeVisible();
  // Even the owner's sign-in doesn't open the kitchen display.
  await owner.goto('/kds');
  await expect(owner).toHaveURL(/\/pair$/);
  expect((await owner.request.get('/api/kds/orders')).status()).toBe(403);

  const staff = await staffPage(browser);
  // Staff see orders by default, not takings and reports (Staff and access).
  expect((await staff.request.get('/admin/orders')).status()).toBe(200);
  expect((await staff.request.get('/admin/reports')).status()).toBe(403);

  // The paired screen opens the KDS, but not the admin.
  const kds = await kdsPage(browser);
  await openKds(kds);
  await kds.goto('/admin');
  await expect(kds).toHaveURL(/\/login/);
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

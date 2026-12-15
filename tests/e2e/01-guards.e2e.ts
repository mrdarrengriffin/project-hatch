import { expect, test } from '@playwright/test';
import { ownerPage, staffPage } from './helpers';

test('signed out, the KDS and admin send you to sign in', async ({ page }) => {
  await page.goto('/kds');
  await expect(page).toHaveURL(/\/login\?next=%2Fkds$/);
  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();

  await page.goto('/admin/items');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fitems$/);

  expect((await page.request.get('/api/kds/orders')).status()).toBe(401);
});

test('owners get the admin and KDS; staff get the KDS but not the admin', async ({ browser }) => {
  const owner = await ownerPage(browser);
  await owner.goto('/admin');
  await expect(owner.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(owner.getByRole('heading', { name: 'Demo Burgers' })).toBeVisible();
  await expect(owner.getByRole('heading', { name: 'Demo Pizza' })).toBeVisible();
  await owner.goto('/kds');
  await expect(owner.getByText('Live')).toBeVisible();

  const staff = await staffPage(browser);
  await staff.goto('/kds');
  await expect(staff.getByText('Live')).toBeVisible();
  const admin = await staff.request.get('/admin');
  expect(admin.status()).toBe(403);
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

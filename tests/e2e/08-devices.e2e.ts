import { expect, test } from '@playwright/test';
import { openKds, openKiosk, staffPage } from './helpers';

test('a new tablet waits for the KDS; staff accept, rename and take it offline; rejected ones start again', async ({ browser, page }) => {
  // A brand-new tablet can't take orders: it asks to join and waits.
  // A clean context: by default contexts here carry the enrolled kiosk's cookie.
  const tablet = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await tablet.goto('/kiosk');
  await expect(tablet).toHaveURL(/\/kiosk\/setup$/);
  const refused = await tablet.request.post('/_actions/checkout', { data: { lines: [{ variationId: 'v_cola', quantity: 1, modifierIds: [] }] } });
  expect(refused.status()).toBe(403);
  await tablet.getByLabel('Kiosk name').fill('Window kiosk');
  await tablet.getByRole('button', { name: 'Ask to join' }).click();
  await expect(tablet.getByRole('heading', { name: 'Waiting for the kitchen display' })).toBeVisible();
  const code = (await tablet.locator('[data-code]').innerText()).trim();

  const kds = await staffPage(browser);
  await openKds(kds);
  await expect(kds.getByRole('button', { name: 'Notifications' })).toContainText(/\d/);
  await kds.getByRole('button', { name: 'Notifications' }).click();
  await kds.locator('.kn.join', { hasText: code }).getByRole('button', { name: 'Accept' }).click();
  await expect(tablet).toHaveURL(/\/kiosk$/, { timeout: 10_000 });

  // Managed from the KDS: rename, take offline (the tablet says to order at the window), bring back.
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  const row = kds.locator('.kd', { hasText: 'Window kiosk' });
  await expect(row).toContainText('Online');
  await row.getByRole('button', { name: 'Rename' }).click();
  await kds.getByLabel('Kiosk name').fill('Window kiosk (left)');
  await kds.getByRole('button', { name: 'Save' }).click();
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  const renamed = kds.locator('.kd', { hasText: 'Window kiosk (left)' });
  await renamed.getByRole('button', { name: 'Take offline' }).click();
  await expect(tablet).toHaveURL(/\/kiosk\/setup$/, { timeout: 10_000 });
  await expect(tablet.getByRole('heading', { name: 'Please order at the window' })).toBeVisible();

  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  await kds.locator('.kd', { hasText: 'Window kiosk (left)' }).getByRole('button', { name: 'Bring online' }).click();
  await expect(tablet).toHaveURL(/\/kiosk$/, { timeout: 10_000 });

  // Removed: the tablet's key stops working and it's back at setup.
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  await kds.locator('.kd', { hasText: 'Window kiosk (left)' }).getByRole('button', { name: 'Remove' }).click();
  await kds.getByRole('button', { name: /^Remove Window kiosk/ }).click();
  await tablet.reload();
  await expect(tablet.getByRole('heading', { name: 'Set up this kiosk' })).toBeVisible();

  // The enrolled burger kiosk is unaffected.
  await openKiosk(page);
});

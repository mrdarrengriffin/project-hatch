import { expect, test } from '@playwright/test';
import { openKds, openKiosk, ownerPage, staffPage } from './helpers';

test('a new tablet waits for the KDS; staff accept, rename and take it offline; rejected ones start again', async ({ browser, page }) => {
  // A long walk through every device state; slower when the whole suite runs.
  test.setTimeout(90_000);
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
  await kds.locator('.kj', { has: kds.getByLabel(`Code ${code}`) }).getByRole('button', { name: 'Accept' }).click();
  await expect(tablet).toHaveURL(/\/kiosk$/, { timeout: 10_000 });

  // The kiosk reports what it's showing and its browser (D41); Devices in the admin shows it.
  // As an Android tablet: battery and model are shown (a desktop's pretend battery isn't).
  const android = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const reported = await tablet.request.post('/api/device', {
    headers: { 'User-Agent': android },
    data: { battery: 15, charging: false, connection: 'wifi', screen: '1280×800', model: 'SM-X200', view: 'menu', errors: 0, lastError: null },
  });
  expect(reported.ok()).toBe(true);
  const owner = await ownerPage(browser);
  await owner.goto('/admin/devices');
  const adminRow = owner.locator('.device', { hasText: 'Window kiosk' });
  await expect(adminRow).toContainText('Battery 15%: plug it in');
  await expect(adminRow).toContainText('showing the menu');
  await expect(adminRow).toContainText('Samsung SM-X200');
  await expect(adminRow).toContainText('Chrome 131 on Android 14');
  // Plugged in, it's fine again.
  await tablet.request.post('/api/device', {
    headers: { 'User-Agent': android },
    data: { battery: 16, charging: true, connection: 'wifi', screen: '1280×800', model: 'SM-X200', view: 'menu', errors: 0, lastError: null },
  });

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

  // A request staff don't recognise is rejected: the tablet stops asking (even on reload) until someone asks again.
  await tablet.getByLabel('Kiosk name').fill('Not ours');
  await tablet.getByRole('button', { name: 'Ask to join' }).click();
  const stranger = (await tablet.locator('[data-code]').innerText()).trim();
  await tablet.reload();
  await expect(tablet.locator('[data-code]')).toHaveText(stranger);
  await kds.getByRole('button', { name: 'Notifications' }).click();
  await kds.locator('.kj', { has: kds.getByLabel(`Code ${stranger}`) }).getByRole('button', { name: 'Reject' }).click();
  await expect(tablet.getByRole('heading', { name: 'Not accepted' })).toBeVisible({ timeout: 10_000 });
  await tablet.reload();
  await expect(tablet.getByRole('heading', { name: 'Not accepted' })).toBeVisible();
  await kds.getByRole('button', { name: 'Notifications' }).click();
  await expect(kds.locator('.kj')).toHaveCount(0);
  await kds.keyboard.press('Escape');

  // The enrolled burger kiosk is unaffected.
  await openKiosk(page);
});

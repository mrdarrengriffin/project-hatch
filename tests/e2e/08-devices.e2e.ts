import { expect, test } from '@playwright/test';
import { openKds, openKiosk, ownerPage, staffPage } from './helpers';

test('a new tablet waits for the KDS; staff accept, rename and take it offline; rejected ones start again', async ({ browser, page }) => {
  // A long walk through every device state; slower when the whole suite runs.
  test.setTimeout(90_000);
  // A brand-new tablet can't take orders: it asks to join and waits.
  // A clean context: by default contexts here carry the enrolled kiosk's cookie.
  // An Android tablet on 15% battery, not charging (until the test plugs it in), so its own reports carry battery and
  // model (D41).
  const android = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const tabletContext = await browser.newContext({ storageState: { cookies: [], origins: [] }, userAgent: android });
  await tabletContext.addInitScript(() => {
    const nav = navigator as Navigator & Record<string, unknown>;
    nav.getBattery = async () => ({ level: 0.15, charging: localStorage.getItem('e2e-charging') === 'yes' });
    Object.defineProperty(navigator, 'userAgentData', { value: { getHighEntropyValues: async () => ({ model: 'SM-X200' }) } });
  });
  const tablet = await tabletContext.newPage();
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

  // The kiosk reports what it's showing, battery and model itself (D41); Devices in the admin shows it.
  const owner = await ownerPage(browser);
  const adminRow = owner.locator('.device', { hasText: 'Window kiosk' });
  await expect(async () => {
    await owner.goto('/admin/devices');
    await expect(adminRow).toContainText('Battery 15%: plug it in', { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(adminRow).toContainText('showing the welcome screen');
  await expect(adminRow).toContainText('Samsung SM-X200');
  await expect(adminRow).toContainText('Chrome 131 on Android 14');
  // Plugged in (the next check-in, here on reload), it's fine again.
  await tablet.evaluate(() => localStorage.setItem('e2e-charging', 'yes'));
  await tablet.reload();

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

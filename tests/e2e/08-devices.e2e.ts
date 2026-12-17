import { expect, test } from '@playwright/test';
import { kdsPage, openKds, openKiosk, ownerPage, pairTablet, renameDevice } from './helpers';

test('a new tablet pairs with a code from the KDS; staff rename it and take it offline; codes work once', async ({ browser, page }) => {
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
  // Nothing happens on the tablet by itself: it can only pair with a code staff opened (D43).
  await tablet.goto('/kiosk');
  await expect(tablet).toHaveURL(/\/pair$/);
  const refused = await tablet.request.post('/_actions/checkout', { data: { lines: [{ variationId: 'v_cola', quantity: 1, modifierIds: [] }] } });
  expect(refused.status()).toBe(403);
  await tablet.getByLabel('Code').fill('000000');
  await tablet.getByRole('button', { name: 'Pair' }).click();
  await expect(tablet.getByRole('alert')).toContainText('That code didn’t work');

  // Staff open a code on the KDS (menu, Devices, Pair a kiosk) and type it on the tablet.
  const kds = await kdsPage(browser);
  await openKds(kds);
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  await kds.getByRole('button', { name: 'Pair a kiosk' }).click();
  const shown = kds.locator('[data-device-code] .kd-code');
  await expect(shown).toHaveText(/^\d{6}$/);
  const code = await shown.innerText();
  await pairTablet(tablet, code, 'kiosk');
  await expect(kds.locator('[data-device-code]')).toHaveCount(0);
  // A code works once.
  const another = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await another.goto('/pair');
  await another.getByLabel('Code').fill(code);
  await another.getByRole('button', { name: 'Pair' }).click();
  await expect(another.getByRole('alert')).toContainText('That code didn’t work');

  // The kiosk reports what it's showing, battery and model itself (D41); Devices in the admin shows it.
  const owner = await ownerPage(browser);
  await renameDevice(owner, 'Kiosk 1', 'Window kiosk');
  await kds.keyboard.press('Escape');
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
  await expect(tablet.getByRole('heading', { name: 'Pair this device' })).toBeVisible();

  // A code staff cancel stops working.
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  await kds.getByRole('button', { name: 'Pair a kiosk' }).click();
  const cancelled = await kds.locator('[data-device-code] .kd-code').innerText();
  await kds.locator('[data-device-code]').getByRole('button', { name: 'Cancel' }).click();
  await expect(kds.locator('[data-device-code]')).toHaveCount(0);
  await tablet.getByLabel('Code').fill(cancelled);
  await tablet.getByRole('button', { name: 'Pair' }).click();
  await expect(tablet.getByRole('alert')).toContainText('That code didn’t work');
  await kds.keyboard.press('Escape');

  // The enrolled burger kiosk is unaffected.
  await openKiosk(page);
});

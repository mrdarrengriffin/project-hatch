import { expect, test } from '@playwright/test';
import { addToBasket, expectNoReload, markNoReload, openKds, openKiosk, ownerPage, kdsPage, tile } from './helpers';

test('price and sold-out changes reach an open kiosk without a reload', async ({ browser, page }) => {
  await openKiosk(page);
  await expect(tile(page, 'Margherita')).toContainText('from £8.00');
  // An item in the basket so it has to update too.
  await addToBasket(page, 'Margherita', { size: '10 inch' });
  await expect(page.locator('[data-total]')).toHaveText('£8.00');
  await markNoReload(page);

  const admin = await ownerPage(browser);
  await admin.goto('/admin/items/i_margh');
  const size = admin.locator('form', { has: admin.locator('input[name="name"][value="10 inch"]') });
  await size.getByLabel('Price (£)').fill('8.40');
  await size.getByRole('button', { name: 'Save size' }).click();
  await expect(admin.getByRole('status')).toHaveText('Saved.');

  await expect(tile(page, 'Margherita')).toContainText('from £8.40');
  await expect(page.locator('[data-total]')).toHaveText('£8.40');
  await expectNoReload(page);

  // Staff switch it off for this truck: the basket line goes, with a notice.
  const staff = await kdsPage(browser);
  await staff.goto('/kds/stock');
  const sw = staff.locator('.item', { has: staff.locator('.name', { hasText: /^Margherita$/ }) }).filter({ hasText: 'All sizes' });
  await sw.click();
  await expect(sw).toContainText('Sold out');

  await expect(tile(page, 'Margherita')).toBeDisabled();
  await expect(tile(page, 'Margherita')).toContainText('Sold out');
  await expect(page.locator('[data-notice]')).toContainText('no longer available');
  await expect(page.locator('[data-total]')).toHaveText('£0.00');
  await expectNoReload(page);

  // Back on for the next tests.
  await sw.click();
  await expect(tile(page, 'Margherita')).toBeEnabled();
});

test('the KDS pauses, resumes and closes ordering, and the kiosk follows live', async ({ browser, page }) => {
  // A long walk through pause, cancel, pay-then-pause and close; slower when the whole suite runs.
  test.setTimeout(60_000);
  // Left on its welcome screen: nobody is using it.
  await page.goto('/kiosk');
  await expect(page.locator('[data-splash]')).toBeVisible();
  await markNoReload(page);
  const kds = await kdsPage(browser);
  await openKds(kds);

  // Nobody ordering: the kiosk shows the paused screen at once (D42).
  const stopped = page.locator('[data-stopped]');
  await kds.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(kds.locator('[data-ordering-state]')).toContainText('Paused');
  await expect(stopped).toBeVisible();
  await expect(stopped).toContainText('catch up');

  await kds.getByRole('button', { name: 'Unpause', exact: true }).click();
  await expect(kds.locator('[data-ordering-state]')).toContainText('Open');
  await expect(stopped).toBeHidden();

  // A customer looking at an item isn't interrupted: the sheet stays, and the KDS shows Pausing, which staff can
  // cancel.
  await page.locator('[data-splash]').click({ timeout: 2000 }).catch(() => {});
  await tile(page, 'Margherita').click();
  await expect(page.locator('#product-dialog')).toBeVisible();
  await kds.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(kds.locator('[data-ordering-state]')).toContainText('Pausing · after the customer at E2E kiosk');
  await expect(page.locator('#product-dialog')).toBeVisible();
  await expect(stopped).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(stopped).toBeHidden();
  await addToBasket(page, 'Cola');
  await kds.getByRole('button', { name: 'Cancel pausing' }).click();
  await expect(kds.locator('[data-ordering-state]')).toContainText('Open');

  // Paused again: the customer still pays, then the kiosk shows the paused screen.
  // Straight after Cancel pausing the bar is still redrawing (live updates), which can swallow a tap: tap again.
  await expect(async () => {
    await kds.getByRole('button', { name: 'Pause', exact: true }).click({ timeout: 2000 });
    await expect(kds.locator('[data-ordering-state]')).toContainText('Pausing', { timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Pay by card' }).click();
  const pay = page.locator('#pay-dialog');
  await pay.getByRole('button', { name: 'Approve' }).click();
  await expect(pay.getByText('Your order number is')).toBeVisible();
  await pay.getByRole('button', { name: 'New order' }).click();
  await expect(stopped).toBeVisible();
  await expect(kds.locator('[data-ordering-state]')).toContainText('Paused');
  await kds.getByRole('button', { name: 'Unpause', exact: true }).click();
  await expect(stopped).toBeHidden();

  await kds.getByRole('button', { name: 'Close', exact: true }).click();
  await kds.getByRole('button', { name: 'Confirm close' }).click();
  await expect(kds.locator('[data-ordering-state]')).toHaveText('Closed');
  await expect(stopped).toContainText('not taking orders');
  await expectNoReload(page);

  // Open again at a chosen location.
  await kds.getByLabel('Location').selectOption({ label: 'Market Square' });
  await kds.getByRole('button', { name: 'Open ordering' }).click();
  await expect(kds.locator('[data-ordering-state]')).toHaveText('Open · Market Square');
  await expect(stopped).toBeHidden();
});

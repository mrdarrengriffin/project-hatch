import { expect, test } from '@playwright/test';
import { addToBasket, expectNoReload, markNoReload, openKiosk, ownerPage, staffPage, tile } from './helpers';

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
  const staff = await staffPage(browser);
  await staff.goto('/kds/stock');
  const sw = staff.locator('.item', { has: staff.locator('.name', { hasText: /^Margherita$/ }) }).filter({ hasText: 'All sizes' });
  await sw.click();
  await expect(sw).toContainText('Sold out');

  await expect(tile(page, 'Margherita')).toBeDisabled();
  await expect(tile(page, 'Margherita')).toContainText('Sold out');
  await expect(page.locator('[data-notice]')).toContainText('no longer available');
  await expect(page.locator('[data-total]')).toHaveText('£0.00');
  await expectNoReload(page);

  // The other truck still sells it.
  const pizza = await browser.newPage();
  await openKiosk(pizza, 'pizza');
  await expect(tile(pizza, 'Margherita')).toBeEnabled();

  // Back on for the next tests.
  await sw.click();
  await expect(tile(page, 'Margherita')).toBeEnabled();
});

test('the KDS pauses, resumes and closes ordering, and the kiosk follows live', async ({ browser, page }) => {
  await openKiosk(page);
  await markNoReload(page);
  const kds = await staffPage(browser);
  await kds.goto('/kds');
  await expect(kds.getByText('Live')).toBeVisible();

  await kds.getByRole('button', { name: /^Pause/ }).click();
  await expect(kds.locator('[data-ordering-state]')).toHaveText('Ordering paused');
  await expect(page.locator('[data-banner]')).toContainText('catch up');
  await expect(tile(page, 'Cola')).toBeDisabled();

  await kds.getByRole('button', { name: 'Resume ordering' }).click();
  await expect(kds.locator('[data-ordering-state]')).toHaveText('Ordering open');
  await expect(tile(page, 'Cola')).toBeEnabled();

  await kds.getByRole('button', { name: 'Close ordering' }).click();
  await kds.getByRole('button', { name: 'Confirm close' }).click();
  await expect(kds.locator('[data-ordering-state]')).toHaveText('Ordering closed');
  await expect(page.locator('[data-banner]')).toContainText('not taking orders');
  await expect(tile(page, 'Cola')).toBeDisabled();
  await expectNoReload(page);

  // Open again at a chosen location.
  await kds.getByLabel('Location').selectOption({ label: 'Market Square' });
  await kds.getByRole('button', { name: 'Open ordering' }).click();
  await expect(kds.locator('[data-ordering-detail]')).toHaveText('at Market Square');
  await expect(tile(page, 'Cola')).toBeEnabled();
});

import { expect, test } from '@playwright/test';
import { expectNoReload, markNoReload, ownerPage, tile } from './helpers';

test('price and sold-out changes reach an open kiosk without a reload', async ({ browser, page }) => {
  await page.goto('/kiosk');
  await expect(tile(page, 'Margherita')).toContainText('£8.00');
  // An item in the basket and the sheet open, so both have to update.
  await tile(page, 'Margherita').click();
  await page.locator('#product-dialog').getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('[data-total]')).toHaveText('£8.00');
  await markNoReload(page);

  const admin = await ownerPage(browser);
  await admin.goto('/admin/menu');
  await admin.getByRole('link', { name: 'Margherita' }).first().click();
  await admin.getByLabel('Price (£)').fill('8.40');
  await admin.getByRole('button', { name: 'Save product' }).click();
  await expect(admin.getByRole('status')).toHaveText('Saved.');

  await expect(tile(page, 'Margherita')).toContainText('£8.40');
  await expect(page.locator('[data-total]')).toHaveText('£8.40');
  await expectNoReload(page);

  // Staff switch it off on the stock page: the basket line goes, with a notice.
  await admin.goto('/kds/stock');
  await admin.locator('.item', { hasText: 'Margherita' }).click();
  await expect(admin.locator('.item', { hasText: 'Margherita' })).toContainText('Sold out');

  await expect(tile(page, 'Margherita')).toBeDisabled();
  await expect(tile(page, 'Margherita')).toContainText('Sold out');
  await expect(page.getByRole('status')).toContainText('Margherita is no longer available');
  await expect(page.locator('[data-total]')).toHaveText('£0.00');
  await expectNoReload(page);

  // Back on for the next tests.
  await admin.locator('.item', { hasText: 'Margherita' }).click();
  await expect(tile(page, 'Margherita')).toBeEnabled();
});

import { expect, test } from '@playwright/test';
import { addToBasket, expectNoReload, markNoReload, openKiosk, orderAtKiosk, ownerPage, setStockCount, stockCount, tile } from './helpers';

test('50 patties: 10 singles leave 40, 5 doubles leave 30, and 0 sells out the burger', async ({ browser, page }) => {
  const admin = await ownerPage(browser);
  await setStockCount(admin, 'Beef patties', 50);

  await openKiosk(page);
  await orderAtKiosk(page, 'Classic Burger', { quantity: 10 });
  expect(await stockCount(admin, 'Beef patties')).toBe(40);

  await orderAtKiosk(page, 'Classic Burger', { quantity: 5, size: 'Double' });
  expect(await stockCount(admin, 'Beef patties')).toBe(30);

  // One patty left: the single is on, the double isn't.
  await markNoReload(page);
  await setStockCount(admin, 'Beef patties', 1);
  await tile(page, 'Classic Burger').click();
  const sheet = page.locator('#product-dialog');
  await expect(sheet.locator('[data-p-sizes] .choice', { hasText: 'Double' })).toContainText('Sold out');
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  // None left: the burger sells out by itself, live; the chicken burger (no patty) stays on.
  await setStockCount(admin, 'Beef patties', 0);
  await expect(tile(page, 'Classic Burger')).toBeDisabled();
  await expect(tile(page, 'Classic Burger')).toContainText('Sold out');
  await expect(tile(page, 'Crispy Chicken')).toBeEnabled();
  await expectNoReload(page);

  // Stock is per truck: the pizza truck doesn't track patties.
  expect((await (await admin.request.get('/admin/stock?brand=pizza')).text()).includes('value="0" placeholder="not tracked" aria-label="Beef patties count"')).toBe(false);

  // Each sale is in the ledger.
  await admin.goto('/admin/stock');
  await expect(admin.locator('table', { hasText: 'Recent' }).or(admin.locator('section', { hasText: 'Recent movements' })).getByText('Sale').first()).toBeVisible();
});

test('two basket lines cannot share the last patties', async ({ browser, page }) => {
  const admin = await ownerPage(browser);
  await setStockCount(admin, 'Beef patties', 3);
  await openKiosk(page);
  // Each line fits on its own (2 and 2 patties); together they need 4.
  await addToBasket(page, 'Classic Burger', { quantity: 2 });
  await addToBasket(page, 'Classic Burger', { size: 'Double' });
  await page.getByRole('button', { name: 'Pay by card' }).click();
  await expect(page.locator('[data-notice]')).toContainText("isn't enough beef patties");
  await expect(page.locator('#pay-dialog')).not.toBeVisible();
  expect(await stockCount(admin, 'Beef patties')).toBe(3);
  await setStockCount(admin, 'Beef patties', 50);
});

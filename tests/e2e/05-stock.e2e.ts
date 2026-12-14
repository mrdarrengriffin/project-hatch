import { expect, test } from '@playwright/test';
import { expectNoReload, markNoReload, orderAtKiosk, ownerPage, setStockCount, stockCount, tile } from './helpers';

test("50 patties: 10 burgers leave 40, 5 doubles leave 30, and 0 sells out the burger", async ({ browser, page }) => {
  const admin = await ownerPage(browser);
  await setStockCount(admin, 'Beef patties', 50);

  await page.goto('/kiosk');
  await orderAtKiosk(page, 'Classic Burger', { quantity: 10 });
  expect(await stockCount(admin, 'Beef patties')).toBe(40);

  await orderAtKiosk(page, 'Classic Burger', { quantity: 5, choices: ['Double'] });
  expect(await stockCount(admin, 'Beef patties')).toBe(30);

  // One patty left: the burger is on, a double isn't.
  await markNoReload(page);
  await setStockCount(admin, 'Beef patties', 1);
  await tile(page, 'Classic Burger').click();
  const sheet = page.locator('#product-dialog');
  await expect(sheet.locator('.choice', { hasText: 'Double' })).toContainText('Sold out');
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  // None left: the burger sells out by itself, live; the chicken burger (no patty) stays on.
  await setStockCount(admin, 'Beef patties', 0);
  await expect(tile(page, 'Classic Burger')).toBeDisabled();
  await expect(tile(page, 'Classic Burger')).toContainText('Sold out');
  await expect(tile(page, 'Crispy Chicken')).toBeEnabled();
  await expectNoReload(page);
});

test('two basket lines cannot share the last patties', async ({ browser, page }) => {
  const admin = await ownerPage(browser);
  await setStockCount(admin, 'Beef patties', 3);
  await page.goto('/kiosk');
  // Each line fits on its own (2 and 2 patties); together they need 4.
  for (const choices of [[], ['Double']]) {
    await tile(page, 'Classic Burger').click();
    const sheet = page.locator('#product-dialog');
    for (const c of choices) await sheet.locator('.choice', { hasText: c }).click();
    if (choices.length === 0) await sheet.getByRole('button', { name: 'One more' }).click();
    await sheet.getByRole('button', { name: /^Add/ }).click();
  }
  page.once('dialog', (d) => {
    expect(d.message()).toMatch(/isn't enough beef patties/);
    void d.accept();
  });
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page.locator('#pay-dialog')).not.toBeVisible();
  expect(await stockCount(admin, 'Beef patties')).toBe(3);
  await setStockCount(admin, 'Beef patties', 50);
});

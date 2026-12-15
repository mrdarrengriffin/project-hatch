import { expect, test } from '@playwright/test';
import { openKiosk, ownerPage, pizzaKioskPage, tile } from './helpers';

test('the owner builds an item with sizes and a modifier list, puts it on a menu, and it shows on the kiosk', async ({ browser, page }) => {
  const admin = await ownerPage(browser);
  const item = `E2E Wrap ${Date.now() % 100000}`;

  // A required list with two choices, one pre-selected; one adds an allergen.
  await admin.goto('/admin/modifiers');
  await admin.getByLabel('Name').fill('Pick a sauce');
  await admin.getByLabel('At least').fill('1');
  await admin.getByLabel('At most').fill('1');
  await admin.getByRole('button', { name: 'Create list' }).click();
  await expect(admin.getByRole('status')).toHaveText('Created.');
  const add = admin.locator('form', { has: admin.getByRole('button', { name: 'Add option' }) });
  for (const [name, price] of [['Garlic mayo', '0'], ['Hot sauce', '0.30']] as const) {
    await add.getByLabel('New option').fill(name);
    await add.getByLabel('Price (£)').fill(price);
    if (name === 'Garlic mayo') await add.getByLabel('Pre-selected').check();
    await add.getByRole('button', { name: 'Add option' }).click();
    await expect(admin.getByRole('status')).toHaveText('Saved.');
  }
  const garlic = admin.locator('.option', { has: admin.locator('input[value="Garlic mayo"]') });
  await garlic.getByText('More: description, allergens, photo').click();
  await garlic.getByLabel('Eggs').check();
  await garlic.getByRole('button', { name: 'Save option' }).click();
  await expect(admin.getByRole('status')).toHaveText('Saved.');

  // The item, in Sides, with a bad price first.
  await admin.goto('/admin/items');
  await admin.locator('section', { has: admin.getByRole('heading', { name: 'Sides' }) }).getByRole('link', { name: 'Add item' }).click();
  await admin.getByLabel('Name').fill(item);
  await admin.getByLabel('Price (£)').fill('six fifty');
  await admin.getByRole('button', { name: 'Create item' }).click();
  await expect(admin.getByText('Enter an amount like 1.25, or leave it blank.')).toBeVisible();
  await admin.getByLabel('Name').fill(item);
  await admin.getByLabel('Price (£)').fill('6.50');
  await admin.getByLabel('Sesame').check();
  await admin.getByLabel('Vegan').check();
  await admin.getByRole('button', { name: 'Create item' }).click();
  await expect(admin.getByRole('status')).toHaveText('Created.');

  // Two sizes: name the first, add a second.
  const firstSize = admin.locator('form', { has: admin.getByRole('button', { name: 'Save size' }) }).first();
  await firstSize.getByLabel('Size name').fill('Regular');
  await firstSize.getByRole('button', { name: 'Save size' }).click();
  await expect(admin.getByRole('status')).toHaveText('Saved.');
  const newSize = admin.locator('form', { has: admin.getByRole('button', { name: 'Add size' }) });
  await newSize.getByLabel('New size').fill('Large');
  await newSize.getByLabel('Price (£)').fill('8.00');
  await newSize.getByRole('button', { name: 'Add size' }).click();
  await expect(admin.getByRole('status')).toHaveText('Saved.');

  await admin.getByLabel('Add a list').selectOption({ label: 'Pick a sauce (choose 1)' });
  await admin.getByRole('button', { name: 'Add list' }).click();
  await expect(admin.getByRole('link', { name: 'Pick a sauce' })).toBeVisible();

  // On the burger brand's menu, in Sides.
  await admin.goto('/admin/menus/mn_burgers');
  const sides = admin.locator('section', { has: admin.locator('input[value="Sides"]') });
  await sides.getByLabel('Add an item').selectOption({ label: item });
  await sides.getByRole('button', { name: 'Add' }).click();
  await expect(sides.getByRole('link', { name: item })).toBeVisible();

  // On the kiosk: tile from-price, size picker, default choice, combined allergens, price with an extra.
  await openKiosk(page);
  await expect(tile(page, item)).toContainText('from £6.50');
  await expect(tile(page, item)).toContainText('Vegan');
  await tile(page, item).click();
  const sheet = page.locator('#product-dialog');
  await expect(sheet.locator('.choice', { hasText: 'Garlic mayo' }).locator('input')).toBeChecked();
  await expect(sheet.locator('[data-p-allergens]')).toHaveText('Contains: Eggs, Sesame.');
  await sheet.locator('.choice', { hasText: 'Hot sauce' }).click();
  await expect(sheet.locator('[data-p-allergens]')).toHaveText('Contains: Sesame.');
  await sheet.locator('[data-p-sizes] .choice', { hasText: 'Large' }).click();
  await expect(sheet.getByRole('button', { name: /^Add/ })).toContainText('£8.30');

  // Not on the pizza brand's menu.
  const pizza = await pizzaKioskPage(browser);
  await openKiosk(pizza);
  await expect(tile(pizza, item)).toHaveCount(0);
});

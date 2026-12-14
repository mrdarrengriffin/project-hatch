import { expect, test } from '@playwright/test';
import { ownerPage, tile } from './helpers';

test('the owner builds a product with an option group and it shows on the kiosk', async ({ browser, page }) => {
  const admin = await ownerPage(browser);
  const product = `E2E Wrap ${Date.now() % 100000}`;

  // Option group with two choices, one pre-selected.
  await admin.goto('/admin/menu/groups');
  await admin.getByLabel('Name (the question the customer sees)').fill('Pick a sauce');
  await admin.getByLabel('Customer must choose at least').fill('1');
  await admin.getByLabel('and at most').fill('1');
  await admin.getByRole('button', { name: 'Create group' }).click();
  await expect(admin.getByRole('status')).toHaveText('Created.');
  const addOption = admin.locator('form', { has: admin.getByRole('heading', { name: 'Add an option' }) });
  for (const [name, price] of [['Garlic mayo', '0'], ['Hot sauce', '0.30']] as const) {
    await addOption.getByLabel('Name').fill(name);
    await addOption.getByLabel('Extra price (£)').fill(price);
    if (name === 'Garlic mayo') await addOption.getByLabel('Pre-selected').check();
    await addOption.getByRole('button', { name: 'Add option' }).click();
    await expect(admin.getByRole('status')).toHaveText('Saved.');
  }

  // Product in Sides, with a bad price first.
  await admin.goto('/admin/menu');
  await admin.getByRole('link', { name: '+ Add product to Sides' }).click();
  await admin.getByLabel('Name').fill(product);
  await admin.getByLabel('Price (£)').fill('six fifty');
  await admin.getByRole('button', { name: 'Create product' }).click();
  await expect(admin.getByText('Enter a price like 4.50.')).toBeVisible();
  await expect(admin.getByLabel('Name')).toHaveValue(product); // typed values kept
  await admin.getByLabel('Price (£)').fill('6.50');
  await admin.getByLabel('Description').fill('Made by the end-to-end test');
  await admin.getByLabel('Sesame').check();
  await admin.getByLabel('Vegan').check();
  await admin.getByRole('button', { name: 'Create product' }).click();
  await expect(admin.getByRole('status')).toHaveText('Created.');

  await admin.getByLabel('Add a group').selectOption({ label: 'Pick a sauce (choose 1)' });
  await admin.getByRole('button', { name: 'Add group' }).click();
  await expect(admin.getByRole('link', { name: 'Pick a sauce' })).toBeVisible();

  // On the kiosk: tile, sheet, options, allergens, price with an extra.
  await page.goto('/kiosk');
  await expect(tile(page, product)).toContainText('£6.50');
  await expect(tile(page, product)).toContainText('Vegan');
  await tile(page, product).click();
  const sheet = page.locator('#product-dialog');
  await expect(sheet.getByText('Pick a sauce')).toBeVisible();
  await expect(sheet.locator('.choice', { hasText: 'Garlic mayo' }).locator('input')).toBeChecked();
  await expect(sheet.getByText('Contains: Sesame.')).toBeAttached();
  await sheet.locator('.choice', { hasText: 'Hot sauce' }).click();
  await expect(sheet.getByRole('button', { name: /^Add/ })).toContainText('£6.80');
});

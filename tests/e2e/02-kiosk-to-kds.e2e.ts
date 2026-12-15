import { expect, test } from '@playwright/test';
import { addToBasket, openKiosk, orderAtKiosk, ownerPage, staffPage, ticket } from './helpers';

test('a card order with a size and an extra is paid, numbered and shows live on the KDS', async ({ page, browser }) => {
  const kds = await staffPage(browser);
  await kds.goto('/kds');
  await expect(kds.getByText('Live')).toBeVisible();

  await openKiosk(page);
  const number = await orderAtKiosk(page, 'Classic Burger', { size: 'Double', choices: ['Bacon'] });
  expect(number).toBeGreaterThan(0);

  // Arrives over the socket: no reload of the KDS.
  const t = ticket(kds, number);
  await expect(t).toBeVisible();
  await expect(t).toContainText('Classic Burger (Double)');
  await expect(t).toContainText('Bacon');
  await expect(t.locator('.status')).toHaveText('New');
  await expect(t).toHaveClass(/alerting/);

  // Tick an item, then move the order on.
  await t.locator('.line', { hasText: 'Classic Burger' }).click();
  await expect(t.locator('li.done')).toHaveCount(1);
  await t.getByRole('button', { name: /Preparing/ }).click();
  await expect(t.locator('.status')).toHaveText('Preparing');
});

test('a declined payment can be retried from the basket', async ({ page }) => {
  await openKiosk(page);
  await addToBasket(page, 'Cola');
  await page.getByRole('button', { name: 'Pay by card' }).click();
  await page.locator('#pay-dialog').getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByText("Payment didn't go through")).toBeVisible();
  await page.getByRole('button', { name: 'Back to my order' }).click();
  await expect(page.locator('[data-lines]')).toContainText('1 × Cola');
});

test('a cash order goes to the kitchen pinned until the cash is collected', async ({ page, browser }) => {
  // Cash is off by default: the owner turns it on for the burger brand only.
  const owner = await ownerPage(browser);
  await owner.goto('/admin/settings/kiosk?for=burgers');
  await owner.getByLabel('Accept cash').selectOption('yes');
  await owner.getByRole('button', { name: 'Save kiosk settings' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');

  const kds = await staffPage(browser);
  await kds.goto('/kds');
  await expect(kds.getByText('Live')).toBeVisible();

  await openKiosk(page);
  await addToBasket(page, 'Water');
  await page.getByRole('button', { name: 'Pay cash at the window' }).click();
  const pay = page.locator('#pay-dialog');
  await expect(pay.getByText('Please pay £1.00 at the window.')).toBeVisible();
  await expect(pay.locator('[data-order-number]')).not.toBeEmpty();
  const number = Number(await pay.locator('[data-order-number]').innerText());

  const t = ticket(kds, number);
  await expect(t).toHaveClass(/cash/);
  await expect(kds.locator('.ticket').first()).toHaveClass(/cash/); // pinned to the top
  await t.getByRole('button', { name: 'Collect £1.00 cash' }).click();
  await expect(t).not.toHaveClass(/cash/);
  await expect(t.getByRole('button', { name: /Collect/ })).toHaveCount(0);
});

test('signed-in staff can comp a meal at the kiosk, and void an order on the KDS with a reason', async ({ browser }) => {
  const kiosk = await staffPage(browser);
  await openKiosk(kiosk);
  await addToBasket(kiosk, 'Fries', { size: 'Large' });
  await kiosk.getByLabel('Comp reason').selectOption({ label: 'Staff meal' });
  await kiosk.getByRole('button', { name: 'Staff comp' }).click();
  await expect(kiosk.getByText('Your order number is')).toBeVisible();
  const number = Number(await kiosk.locator('[data-order-number]').innerText());

  const kds = await staffPage(browser);
  await kds.goto('/kds');
  const t = ticket(kds, number);
  await expect(t.locator('.tag-comp')).toHaveText('Comp');

  await t.getByText('More').click();
  await t.getByLabel('Void reason').selectOption({ label: 'Accidental order' });
  await t.getByRole('button', { name: 'Void' }).click();
  await expect(t).toHaveCount(0);

  // The audit trail in the admin.
  const owner = await ownerPage(browser);
  await owner.goto('/admin/orders?state=voided');
  await owner.getByRole('link', { name: String(number) }).first().click();
  const money = owner.locator('section', { has: owner.getByRole('heading', { name: 'Payments' }) });
  await expect(money).toContainText('comp');
  await expect(money).toContainText('Staff meal');
  await expect(money).toContainText('void');
  await expect(money).toContainText('Accidental order');
});

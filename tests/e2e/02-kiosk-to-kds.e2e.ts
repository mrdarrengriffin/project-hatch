import { expect, test } from '@playwright/test';
import { addToBasket, openKds, openKiosk, orderAtKiosk, ownerPage, staffPage, ticket, ticketStatus } from './helpers';

test('a card order with a size and an extra is paid, numbered and shows live on the KDS', async ({ page, browser }) => {
  const kds = await staffPage(browser);
  await openKds(kds);

  await openKiosk(page);
  const number = await orderAtKiosk(page, 'Classic Burger', { size: 'Double', choices: ['Bacon'] });
  expect(number).toBeGreaterThan(0);

  // Arrives over the socket: no reload of the KDS.
  const t = ticket(kds, number);
  await expect(t).toBeVisible();
  await expect(t).toContainText('Classic Burger (Double)');
  await expect(t).toContainText('Bacon');
  await expect(ticketStatus(t)).toContainText('New');
  await expect(t).toHaveClass(/kt--alert/);

  // Tick an item, then move the order on.
  await t.locator('[data-line]', { hasText: 'Classic Burger' }).click();
  await expect(t.locator('.kt-line.is-done')).toHaveCount(1);
  await t.getByRole('button', { name: /Preparing/ }).click();
  await expect(ticketStatus(t)).toContainText('Preparing');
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
  // Cash is off by default: the owner turns it on.
  const owner = await ownerPage(browser);
  await owner.goto('/admin/settings/payments');
  await owner.getByLabel('Take cash').check();
  await owner.getByRole('button', { name: 'Save payment settings' }).click();
  await expect(owner.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

  const kds = await staffPage(browser);
  await openKds(kds);

  await openKiosk(page);
  await addToBasket(page, 'Water');
  await page.getByRole('button', { name: 'Pay cash at the window' }).click();
  const pay = page.locator('#pay-dialog');
  await expect(pay.getByText('Please pay £1.00 at the window.')).toBeVisible();
  await expect(pay.locator('[data-order-number]')).not.toBeEmpty();
  const number = Number(await pay.locator('[data-order-number]').innerText());

  const t = ticket(kds, number);
  await expect(t.locator('.kt-cash')).toContainText('Collect £1.00 cash');
  await expect(kds.locator('.kt').first()).toHaveAttribute('data-order', (await t.getAttribute('data-order'))!); // pinned to the top
  await t.getByRole('button', { name: 'Collected' }).click();
  await expect(t.locator('.kt-cash')).toHaveCount(0);
  await expect(ticketStatus(t)).toContainText('Paid £1.00');
});

test('a staff meal is a cash order refunded on the KDS as "Staff meal"; an accidental order is voided', async ({ page, browser }) => {
  // Staff order like anyone else, paying cash (switched on for the burger brand earlier in this file).
  await openKiosk(page);
  await expect(page.getByRole('button', { name: 'Staff comp' })).toHaveCount(0);
  await addToBasket(page, 'Fries', { size: 'Large' });
  await page.getByRole('button', { name: 'Pay cash at the window' }).click();
  const pay = page.locator('#pay-dialog');
  await expect(pay.locator('[data-order-number]')).not.toBeEmpty();
  const meal = Number(await pay.locator('[data-order-number]').innerText());
  await pay.getByRole('button', { name: 'New order' }).click();
  await page.locator('[data-splash]').click();

  const kds = await staffPage(browser);
  await openKds(kds);
  const t = ticket(kds, meal);
  await t.getByRole('button', { name: 'More actions' }).click();
  await kds.locator('[data-pop]').getByRole('button', { name: 'Staff meal' }).click();
  // The cash due goes; the meal stays on the KDS to be made.
  await expect(ticketStatus(t)).toContainText('Refunded');
  await expect(t.locator('.kt-cash')).toHaveCount(0);

  // An accidental order is voided and leaves the KDS.
  const oops = await orderAtKiosk(page, 'Cola');
  const o = ticket(kds, oops);
  await o.getByRole('button', { name: 'More actions' }).click();
  await kds.locator('[data-pop]').getByRole('button', { name: 'Accidental order' }).click();
  await expect(o).toHaveCount(0);

  // The audit trail in the admin.
  const owner = await ownerPage(browser);
  await owner.goto('/admin/orders?state=refunded');
  await owner.getByRole('link', { name: String(meal), exact: true }).first().click();
  const money = owner.locator('section', { has: owner.getByRole('heading', { name: 'Payments' }) });
  await expect(money).toContainText('Refund');
  await expect(money).toContainText('Staff meal');
  await owner.goto('/admin/orders?state=voided');
  await owner.getByRole('link', { name: String(oops), exact: true }).first().click();
  await expect(owner.locator('section', { has: owner.getByRole('heading', { name: 'Payments' }) })).toContainText('Accidental order');
});

test('a customer can cancel at the card machine and gets their basket back', async ({ page }) => {
  await openKiosk(page);
  await addToBasket(page, 'Cola');
  await page.getByRole('button', { name: 'Pay by card' }).click();
  const pay = page.locator('#pay-dialog');
  await expect(pay.getByText('Follow the instructions on the card machine.')).toBeVisible();
  await pay.getByRole('button', { name: 'Cancel' }).click();
  await expect(pay.getByText("Payment didn't go through")).toBeVisible({ timeout: 10_000 });
  await pay.getByRole('button', { name: 'Back to my order' }).click();
  await expect(page.locator('[data-lines]')).toContainText('Cola');
});

test('a refunded order that was kept can be removed from the kitchen; cancelling it again says what to do', async ({ page, browser }) => {
  const number = await (async () => {
    await openKiosk(page);
    return orderAtKiosk(page, 'Water');
  })();
  const kds = await staffPage(browser);
  await openKds(kds);
  const t = ticket(kds, number);
  await t.getByRole('button', { name: 'More actions' }).click();
  const pop = kds.locator('[data-pop]');
  await expect(pop).toContainText('Refund (keep the order)');
  await pop.getByRole('button', { name: 'Unsatisfied customer' }).click();
  await expect(ticketStatus(t)).toContainText('Refunded');

  // Fully refunded: no second cancel or refund, just "Remove from kitchen".
  await t.getByRole('button', { name: 'More actions' }).click();
  await expect(pop).not.toContainText('Cancel order (not made)');
  await pop.getByRole('button', { name: 'Remove from kitchen' }).click();
  await expect(t).toHaveCount(0, { timeout: 15_000 });
});

test('Recent orders on the KDS finds a collected order by number and refunds it', async ({ page, browser }) => {
  await openKiosk(page);
  const number = await orderAtKiosk(page, 'Cola');
  const kds = await staffPage(browser);
  await openKds(kds);
  // Collected (the last status) and gone from the board.
  const t = ticket(kds, number);
  await t.getByRole('button', { name: 'More actions' }).click();
  await kds.locator('[data-pop] [data-set]').last().click();
  await kds.getByRole('button', { name: 'Recent orders' }).click();
  await kds.getByLabel('Find an order').fill(String(number));
  const row = kds.locator('.kr', { has: kds.locator('.kr-row strong', { hasText: new RegExp(`^${number}$`) }) });
  await expect(row).toHaveCount(1);
  await row.locator('.kr-row').click();
  await row.getByRole('button', { name: 'Unsatisfied customer' }).click();
  await expect(kds.locator('[data-toast]')).toContainText('Order refunded');
  await expect(row).toContainText('Refunded');
});

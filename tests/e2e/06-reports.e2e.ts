import { expect, test } from '@playwright/test';
import { addToBasket, openKiosk, ownerPage, staffPage, ticket } from './helpers';

test('closing with a cash count gives an end-of-day report with the cash-up, and items export as CSV', async ({ page, browser }) => {
  const kds = await staffPage(browser);
  await kds.goto('/kds');
  await expect(kds.getByText('Live')).toBeVisible();

  // A cash sale in today's open session (cash was switched on for the burger brand in 02).
  await openKiosk(page);
  await addToBasket(page, 'Water');
  await page.getByRole('button', { name: 'Pay cash at the window' }).click();
  const pay = page.locator('#pay-dialog');
  await expect(pay.locator('[data-order-number]')).not.toBeEmpty();
  const number = Number(await pay.locator('[data-order-number]').innerText());
  await ticket(kds, number).getByRole('button', { name: 'Collect £1.00 cash' }).click();
  await expect(ticket(kds, number)).not.toHaveClass(/cash/);

  // Close with £1.50 counted (no float was set when this session opened).
  await kds.getByRole('button', { name: 'Close ordering' }).click();
  await kds.getByLabel('Cash counted (£)').fill('1.50');
  await kds.getByRole('button', { name: 'Confirm close' }).click();
  await expect(kds.locator('[data-ordering-state]')).toHaveText('Ordering closed');

  const owner = await ownerPage(browser);
  await owner.goto('/admin/reports?brand=burgers');
  await expect(owner.getByRole('heading', { name: 'Takings' })).toBeVisible();
  await owner.locator('section', { hasText: 'End of day' }).locator('tbody a').first().click();
  const cashUp = owner.locator('section', { has: owner.getByRole('heading', { name: 'Cash-up' }) });
  await expect(cashUp.locator('tr', { hasText: 'Expected in the till' })).toContainText('£1.00');
  await expect(cashUp.locator('tr', { hasText: 'Counted' })).toContainText('£1.50');
  await expect(cashUp.locator('tr', { hasText: 'Difference' })).toContainText('+£0.50');
  await expect(owner.locator('section', { has: owner.getByRole('heading', { name: 'By payment type' }) })).toContainText('Cash');
  await expect(owner.locator('section', { has: owner.getByRole('heading', { name: 'Items' }) })).toContainText('Water');

  const csv = await owner.request.get('/api/reports/items.csv?brand=burgers');
  expect(csv.headers()['content-type']).toContain('text/csv');
  const body = await csv.text();
  expect(body.startsWith('Item,Category,Quantity,Sales (£),Cost (£),Margin (£)')).toBe(true);
  expect(body).toContain('Water,Drinks');
  expect((await page.request.get('/api/reports/items.csv')).status()).toBe(401);

  // Reopen, with a float this time.
  await kds.getByLabel('Cash float (£)').fill('20');
  await kds.getByRole('button', { name: 'Open ordering' }).click();
  await expect(kds.locator('[data-ordering-state]')).toHaveText('Ordering open');
});

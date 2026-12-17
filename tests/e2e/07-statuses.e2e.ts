import { expect, test } from '@playwright/test';
import { openKds, openKiosk, orderAtKiosk, ownerPage, kdsPage, ticket, ticketStatus } from './helpers';

test('the owner adds a Cooking status, moves it into place, and sets an order to it from the admin', async ({ page, browser }) => {
  const owner = await ownerPage(browser);
  await owner.goto('/admin/settings/statuses');
  await owner.getByLabel('New status', { exact: true }).fill('Cooking');
  await owner.getByRole('button', { name: 'Add status' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');
  // New statuses go last (after Collected): move it up twice, to after Preparing.
  for (let i = 0; i < 2; i++) await owner.getByRole('button', { name: 'Move Cooking up' }).click();
  const names = await owner.locator('.status-row input[name="name"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(names).toEqual(['New', 'Preparing', 'Cooking', 'Ready to collect', 'Collected']);

  // A status that orders have had can't be deleted.
  owner.once('dialog', (d) => void d.accept());
  await owner.locator('.status-row', { has: owner.locator('input[value="New"]') }).getByRole('button', { name: 'Delete' }).click();
  await expect(owner.getByRole('alert')).toContainText('stays for their history');

  const kds = await kdsPage(browser);
  await openKds(kds);
  await openKiosk(page);
  const number = await orderAtKiosk(page, 'Cola');

  // Tapping on the KDS now goes New → Preparing → Cooking.
  await ticket(kds, number).getByRole('button', { name: /Preparing/ }).click();
  await expect(ticket(kds, number).getByRole('button', { name: /Cooking/ })).toBeVisible();

  // And the admin can set any status.
  await owner.goto('about:blank'); // leave the live statuses page first, so its own reload can't race us
  await owner.goto('/admin/orders');
  await owner.getByRole('link', { name: String(number), exact: true }).first().click();
  await owner.getByLabel('Status').selectOption({ label: 'Ready to collect' });
  await owner.getByRole('button', { name: 'Set status' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');
  await expect(ticketStatus(ticket(kds, number))).toContainText('Ready to collect');
});

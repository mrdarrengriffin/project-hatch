import { expect, test } from '@playwright/test';
import { orderAtKiosk, ownerPage } from './helpers';

test('a kiosk order with options is paid, numbered and shows live on the KDS', async ({ page, browser }) => {
  const kds = await ownerPage(browser);
  await kds.goto('/kds');
  await expect(kds.getByText('Live')).toBeVisible();

  await page.goto('/kiosk');
  const number = await orderAtKiosk(page, 'Classic Burger', { choices: ['Double', 'Bacon'] });
  expect(number).toBeGreaterThan(0);

  // Arrives over the socket: no reload of the KDS.
  const ticket = kds.locator('.ticket', { hasText: `#${number}` });
  await expect(ticket).toBeVisible();
  await expect(ticket).toContainText('Classic Burger');
  await expect(ticket).toContainText('Double');
  await expect(ticket).toContainText('Bacon');
  await expect(ticket.locator('.status')).toHaveText('Awaiting prep');

  await ticket.getByRole('button', { name: /Prepping/ }).click();
  await expect(ticket.locator('.status')).toHaveText('Prepping');
});

test('a declined payment can be retried from the basket', async ({ page }) => {
  await page.goto('/kiosk');
  await page.locator('.product', { hasText: 'Cola' }).first().click();
  await page.locator('#product-dialog').getByRole('button', { name: /^Add/ }).click();
  await page.getByRole('button', { name: 'Pay' }).click();
  await page.locator('#pay-dialog').getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByText('Payment didn\'t go through')).toBeVisible();
  await page.getByRole('button', { name: 'Back to my order' }).click();
  await expect(page.locator('[data-lines]')).toContainText('1 × Cola');
});

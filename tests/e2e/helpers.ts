import { expect, type Browser, type Page } from '@playwright/test';

/** Signed-in owner session, written by auth.setup.ts. */
export const OWNER_STATE = 'tests/e2e/.auth/owner.json';

/** A page signed in as the demo truck's owner. */
export async function ownerPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: OWNER_STATE });
  return context.newPage();
}

/** Mark the page so a test can prove it updated without a reload. */
export async function markNoReload(page: Page) {
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
}
export async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
}

/** The kiosk tile for a product (its accessible name includes the product name). */
export const tile = (page: Page, product: string) =>
  page.locator('.product').filter({ has: page.locator('.name', { hasText: new RegExp(`^${product}$`) }) });

/**
 * Order at the kiosk and pay with the simulated card machine. Returns the order number shown.
 * `choices` are option names to tap in the product sheet.
 */
export async function orderAtKiosk(page: Page, product: string, { quantity = 1, choices = [] as string[] } = {}) {
  await tile(page, product).click();
  const sheet = page.locator('#product-dialog');
  await expect(sheet).toBeVisible();
  for (const choice of choices) await sheet.locator('.choice', { hasText: choice }).click();
  for (let i = 1; i < quantity; i++) await sheet.getByRole('button', { name: 'One more' }).click();
  await expect(sheet.locator('[data-p-qty]')).toHaveText(String(quantity));
  await sheet.getByRole('button', { name: /^Add/ }).click();
  await page.getByRole('button', { name: 'Pay' }).click();
  const pay = page.locator('#pay-dialog');
  await pay.getByRole('button', { name: 'Approve' }).click();
  await expect(pay.getByText('Your order number is')).toBeVisible();
  const number = await pay.locator('[data-order-number]').innerText();
  await pay.getByRole('button', { name: 'New order' }).click();
  return Number(number);
}

/**
 * Current count of a stock item, read from the admin stock page over HTTP. (Not by navigating: an open admin
 * page reloads itself when a sale changes stock, which would race the navigation.)
 */
export async function stockCount(page: Page, item: string): Promise<number> {
  const html = await (await page.request.get('/admin/stock')).text();
  const input = new RegExp(`value="(-?\\d+)"[^>]*aria-label="${item} count"`).exec(html);
  if (!input) throw new Error(`No count for ${item} on /admin/stock`);
  return Number(input[1]);
}

/** Set one stock count on the admin stock page. */
export async function setStockCount(page: Page, item: string, count: number) {
  await page.goto('about:blank'); // leave any live admin page first, so its auto-reload can't race us
  await page.goto('/admin/stock');
  await page.getByLabel(`${item} count`).fill(String(count));
  await page.getByRole('button', { name: 'Save counts' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
}

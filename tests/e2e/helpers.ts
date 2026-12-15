import { expect, type Browser, type Page } from '@playwright/test';

/** Signed-in sessions for the seeded demo accounts, written by auth.setup.ts. */
export const OWNER_STATE = 'tests/e2e/.auth/owner.json';
export const STAFF_STATE = 'tests/e2e/.auth/staff.json';
/** Tablets enrolled as kiosks in auth.setup.ts (the burger one is every test's default page). */
export const KIOSK_STATE = 'tests/e2e/.auth/kiosk.json';
export const KIOSK_PIZZA_STATE = 'tests/e2e/.auth/kiosk-pizza.json';

/** Made-up demo logins from scripts/seed/0001_demo.sql. */
export const DEMO_PASSWORD = 'demo-password';

export async function ownerPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ storageState: OWNER_STATE })).newPage();
}

export async function staffPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ storageState: STAFF_STATE })).newPage();
}

/** The pizza brand's kiosk tablet. */
export async function pizzaKioskPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ storageState: KIOSK_PIZZA_STATE })).newPage();
}


/** Mark the page so a test can prove it updated without a reload. */
export async function markNoReload(page: Page) {
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
}
export async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
}

/** Open the kiosk (the page's tablet decides the brand) and tap through the splash screen. */
export async function openKiosk(page: Page) {
  await page.goto('/kiosk');
  const splash = page.locator('[data-splash]');
  if (await splash.isVisible()) await splash.click();
  await expect(splash).toBeHidden();
}

/** The kiosk tile for an item. */
export const tile = (page: Page, item: string) =>
  page.locator('.product').filter({ has: page.locator('.name', { hasText: new RegExp(`^${item}$`) }) });

/** Open an item's sheet, pick a size and choices, set the quantity, and add it to the basket. */
export async function addToBasket(page: Page, item: string, { quantity = 1, size = '', choices = [] as string[] } = {}) {
  await tile(page, item).click();
  const sheet = page.locator('#product-dialog');
  await expect(sheet).toBeVisible();
  if (size) await sheet.locator('[data-p-sizes] .choice', { hasText: size }).click();
  for (const choice of choices) await sheet.locator('[data-p-groups] .choice', { hasText: choice }).click();
  for (let i = 1; i < quantity; i++) await sheet.getByRole('button', { name: 'One more' }).click();
  await expect(sheet.locator('[data-p-qty]')).toHaveText(String(quantity));
  await sheet.getByRole('button', { name: /^Add/ }).click();
  await expect(sheet).toBeHidden();
}

/** Pay by (simulated) card and return the order number. */
export async function payByCard(page: Page): Promise<number> {
  await page.getByRole('button', { name: 'Pay by card' }).click();
  const pay = page.locator('#pay-dialog');
  await pay.getByRole('button', { name: 'Approve' }).click();
  await expect(pay.getByText('Your order number is')).toBeVisible();
  const number = Number(await pay.locator('[data-order-number]').innerText());
  await pay.getByRole('button', { name: 'New order' }).click();
  // New order goes back to the splash screen.
  await page.locator('[data-splash]').click();
  return number;
}

export async function orderAtKiosk(page: Page, item: string, opts: Parameters<typeof addToBasket>[2] = {}) {
  await addToBasket(page, item, opts);
  return payByCard(page);
}

/**
 * A truck's count of an ingredient, read from the admin stock page over HTTP. (Not by navigating: an open admin
 * page reloads itself when a sale changes stock, which would race the navigation.)
 */
export async function stockCount(page: Page, ingredient: string, brand = 'burgers'): Promise<number> {
  const html = await (await page.request.get(`/admin/stock?brand=${brand}`)).text();
  const input = new RegExp(`value="(-?\\d+)"[^>]*aria-label="${ingredient} count"`).exec(html);
  if (!input) throw new Error(`No count for ${ingredient} on /admin/stock`);
  return Number(input[1]);
}

/** Set one count on a truck from the admin stock page. */
export async function setStockCount(page: Page, ingredient: string, count: number, brand = 'burgers') {
  await page.goto('about:blank'); // leave any live admin page first, so its auto-reload can't race us
  await page.goto(`/admin/stock?brand=${brand}`);
  await page.getByLabel(`${ingredient} count`).fill(String(count));
  await page.getByRole('button', { name: 'Save counts' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
}

/** Open the KDS (default brand), tap through "Tap anywhere to continue" and wait for the live connection. */
export async function openKds(kds: Page) {
  await kds.goto('/kds');
  await kds.locator('[data-tap]').click();
  await expect(kds.locator('.kb-conn')).toHaveText('Live');
}

/** The KDS ticket for an order number (its header reads "41 – Sam"). */
export const ticket = (kds: Page, number: number) =>
  kds.locator('.kt', { has: kds.locator('.kt-who strong', { hasText: new RegExp(`^${number}( – |$)`) }) });

/** The ticket's status line ("New · Paid £8.50"). */
export const ticketStatus = (t: ReturnType<typeof ticket>) => t.locator('.kt-who small');

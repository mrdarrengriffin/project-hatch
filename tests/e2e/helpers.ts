import { expect, type Browser, type Page } from '@playwright/test';

/** Signed-in sessions for the seeded demo accounts, written by auth.setup.ts. */
export const OWNER_STATE = 'tests/e2e/.auth/owner.json';
export const STAFF_STATE = 'tests/e2e/.auth/staff.json';
/** The kitchen display paired in auth.setup.ts (D43): a device, not a person. */
export const KDS_STATE = 'tests/e2e/.auth/kds.json';
/** The tablet paired as a kiosk in auth.setup.ts: every test's default page. */
export const KIOSK_STATE = 'tests/e2e/.auth/kiosk.json';

/** Made-up demo logins from scripts/seed/0001_demo.sql. */
export const DEMO_PASSWORD = 'demo-password';

export async function ownerPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ storageState: OWNER_STATE })).newPage();
}

/** A signed-in staff member (the admin, not the KDS). */
export async function staffPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ storageState: STAFF_STATE })).newPage();
}

/** The paired kitchen display. */
export async function kdsPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ storageState: KDS_STATE })).newPage();
}

/** Open a pairing code in the admin (as the owner) and return it (D43). */
export async function openPairingCode(owner: Page, kind: 'kiosk' | 'kds'): Promise<string> {
  await owner.goto('/admin/devices');
  await owner.getByRole('button', { name: kind === 'kds' ? 'Pair a kitchen display' : 'Pair a kiosk' }).click();
  const code = owner.locator('[data-device-code]', { hasText: kind === 'kds' ? 'new kitchen display' : 'new kiosk' }).locator('.pair-code');
  await expect(code).toHaveText(/^\d{6}$/);
  return code.innerText();
}

/** Type a pairing code on a fresh tablet; it lands on the kiosk or KDS. */
export async function pairTablet(tablet: Page, code: string, kind: 'kiosk' | 'kds') {
  await tablet.goto('/pair');
  await tablet.getByLabel('Code').fill(code);
  await tablet.getByRole('button', { name: 'Pair' }).click();
  await expect(tablet).toHaveURL(kind === 'kds' ? /\/kds$/ : /\/kiosk$/);
}

/** Rename a device from the admin's Devices page. */
export async function renameDevice(owner: Page, from: string, to: string) {
  await owner.goto('about:blank'); // leave a Devices page that may be reloading itself (a code was just used)
  await owner.goto('/admin/devices');
  await owner.locator('.device', { has: owner.locator('strong', { hasText: new RegExp(`^${from}$`) }) }).getByRole('button', { name: 'Rename' }).click();
  await owner.getByLabel('New name').fill(to);
  await owner.getByRole('button', { name: 'Save' }).click();
  await expect(owner.locator('.device strong', { hasText: new RegExp(`^${to}$`) })).toBeVisible();
}



/** Mark the page so a test can prove it updated without a reload. */
export async function markNoReload(page: Page) {
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
}
export async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
}

/** Open the kiosk (on the page's enrolled tablet) and tap through the splash screen. */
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
export async function stockCount(page: Page, ingredient: string): Promise<number> {
  const html = await (await page.request.get(`/admin/stock`)).text();
  const input = new RegExp(`value="(-?\\d+)"[^>]*aria-label="${ingredient} count"`).exec(html);
  if (!input) throw new Error(`No count for ${ingredient} on /admin/stock`);
  return Number(input[1]);
}

/** Set one count on a truck from the admin stock page. */
export async function setStockCount(page: Page, ingredient: string, count: number) {
  await page.goto('about:blank'); // leave any live admin page first, so its auto-reload can't race us
  await page.goto(`/admin/stock`);
  await page.getByLabel(`${ingredient} count`).fill(String(count));
  await page.getByRole('button', { name: 'Save counts' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
}

/** Open the KDS, tap through "Tap anywhere to continue" and wait for the live connection. */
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

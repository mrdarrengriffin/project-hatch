import { expect, test as setup, type Browser } from '@playwright/test';
import { DEMO_PASSWORD, KIOSK_PIZZA_STATE, KIOSK_STATE, OWNER_STATE, STAFF_STATE } from './helpers';

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/kds$/);
}

// The seeded demo accounts (made-up, local only).
for (const [email, state] of [
  ['owner@demo.test', OWNER_STATE],
  ['staff@demo.test', STAFF_STATE],
] as const) {
  setup(`sign in as ${email}`, async ({ page }) => {
    await signIn(page, email);
    await page.context().storageState({ path: state });
  });
}

/** A tablet asks to join as a kiosk and staff accept it on that brand's KDS (D32). Saves the tablet's cookie. */
async function enrolKiosk(browser: Browser, name: string, brand: string, path: string) {
  const tablet = await (await browser.newContext()).newPage();
  await tablet.goto('/kiosk');
  await expect(tablet).toHaveURL(/\/kiosk\/setup$/);
  await tablet.getByLabel('Kiosk name').fill(name);
  await tablet.getByRole('button', { name: 'Ask to join' }).click();
  const code = (await tablet.locator('[data-code]').innerText()).trim();

  const kds = await (await browser.newContext({ storageState: STAFF_STATE })).newPage();
  await kds.goto(`/kds?brand=${brand}`);
  await kds.locator('[data-tap]').click();
  await kds.getByRole('button', { name: 'Notifications' }).click();
  await kds.locator('.kn.join', { has: kds.getByLabel(`Code ${code}`) }).getByRole('button', { name: 'Accept' }).click();

  await expect(tablet).toHaveURL(/\/kiosk$/, { timeout: 10_000 });
  await tablet.context().storageState({ path });
}

setup('enrol the burger and pizza kiosks', async ({ browser }) => {
  await enrolKiosk(browser, 'E2E burger kiosk', 'burgers', KIOSK_STATE);
  await enrolKiosk(browser, 'E2E pizza kiosk', 'pizza', KIOSK_PIZZA_STATE);
});

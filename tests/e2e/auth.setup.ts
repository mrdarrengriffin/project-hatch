import { expect, test as setup, type Browser } from '@playwright/test';
import { DEMO_PASSWORD, KDS_STATE, KIOSK_STATE, OWNER_STATE, STAFF_STATE, openPairingCode, ownerPage, pairTablet, renameDevice } from './helpers';

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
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

/** Pair a fresh tablet by a code the owner opens in the admin (D43), name it, and save its cookie. */
async function pair(browser: Browser, kind: 'kiosk' | 'kds', name: string, path: string) {
  const owner = await ownerPage(browser);
  const code = await openPairingCode(owner, kind);
  const tablet = await (await browser.newContext()).newPage();
  await pairTablet(tablet, code, kind);
  await renameDevice(owner, kind === 'kds' ? 'Kitchen display 1' : 'Kiosk 1', name);
  await tablet.context().storageState({ path });
}

setup('pair a kitchen display and a kiosk', async ({ browser }) => {
  // The owner signs in first (the setup tests above run in order).
  await pair(browser, 'kds', 'E2E kitchen', KDS_STATE);
  await pair(browser, 'kiosk', 'E2E kiosk', KIOSK_STATE);
});

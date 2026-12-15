import { expect, test as setup } from '@playwright/test';
import { DEMO_PASSWORD, OWNER_STATE, STAFF_STATE } from './helpers';

// The seeded demo accounts (made-up, local only).
for (const [email, state] of [
  ['owner@demo.test', OWNER_STATE],
  ['staff@demo.test', STAFF_STATE],
] as const) {
  setup(`sign in as ${email}`, async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/kds$/);
    await page.context().storageState({ path: state });
  });
}

import { expect, test } from '@playwright/test';
import { ownerPage } from './helpers';

// Uses Hatch's Square app from `.dev.vars` (D34); skipped where it isn't set up.
test('owners connect each brand to its own Square account (live or test mode)', async ({ browser }) => {
  const owner = await ownerPage(browser);
  await owner.goto('/admin/settings/square');
  await expect(owner.getByRole('heading', { name: 'Demo Burgers' })).toBeVisible();
  const connect = owner.locator('[data-brand]').first().getByRole('link', { name: 'Connect test mode (sandbox)' });
  test.skip((await connect.count()) === 0, 'Square sandbox is not configured in .dev.vars');

  // Connecting sends the owner to Square's approval page, asking only for what Hatch needs.
  const href = (await connect.getAttribute('href'))!;
  const res = await owner.request.get(href, { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  const to = new URL(res.headers().location!);
  expect(to.origin + to.pathname).toBe('https://connect.squareupsandbox.com/oauth2/authorize');
  expect(to.searchParams.get('scope')).toBe('MERCHANT_PROFILE_READ PAYMENTS_READ PAYMENTS_WRITE DEVICE_CREDENTIAL_MANAGEMENT DEVICES_READ');
  const state = to.searchParams.get('state')!;

  // Square's return: a tampered state is refused before anything is stored.
  const back = await owner.request.get(`/api/square/oauth/callback?code=x&state=${state.slice(0, -2)}xx`, { maxRedirects: 0 });
  expect(back.status()).toBe(400);
  expect(await back.text()).toContain('expired');

  // Staff can't start a connection.
  const staff = await browser.newContext({ storageState: 'tests/e2e/.auth/staff.json' });
  const blocked = await staff.request.get(href, { maxRedirects: 0 });
  expect(blocked.status()).toBe(403);
});

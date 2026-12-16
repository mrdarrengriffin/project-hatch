import { expect, test } from '@playwright/test';
import { ownerPage } from './helpers';

// Uses Hatch's Square app from `.dev.vars` (D34); skipped where it isn't set up.
test('owners connect the business to its own Square account (live or test mode)', async ({ browser }) => {
  const owner = await ownerPage(browser);
  await owner.goto('/admin/settings/square');
  await expect(owner.getByRole('heading', { name: 'Square account' })).toBeVisible();
  const connect = owner.locator('[data-env="sandbox"]').getByRole('link', { name: 'Connect test mode' });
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

  // The business switches between live and test mode in Payments settings; the Square page shows which is in use.
  await owner.goto('/admin/settings/payments');
  await owner.getByLabel('Live or test mode').selectOption('test');
  await owner.getByRole('button', { name: /Save/ }).click();
  await owner.goto('/admin/settings/square');
  await expect(owner.getByText('In use now: Test mode (nobody is charged)')).toBeVisible();
  await expect(owner.locator('[data-env="sandbox"]')).toContainText('In use');
  await owner.goto('/admin/settings/payments');
  await owner.getByLabel('Live or test mode').selectOption('live');
  await owner.getByRole('button', { name: /Save/ }).click();

  // Staff can't start a connection.
  const staff = await browser.newContext({ storageState: 'tests/e2e/.auth/staff.json' });
  const blocked = await staff.request.get(href, { maxRedirects: 0 });
  expect(blocked.status()).toBe(403);
});

test('Square webhooks are only trusted with a valid signature', async ({ request }) => {
  // The platform host's webhook (D34); signed with the sandbox subscription's key from .dev.vars.
  const vars = (await import('node:fs')).readFileSync('.dev.vars', 'utf8');
  const key = /^SQUARE_SANDBOX_WEBHOOK_SIGNATURE_KEY=(.+)$/m.exec(vars)?.[1]?.trim();
  test.skip(!key || key === 'replace-me', 'No sandbox webhook key in .dev.vars');
  const body = JSON.stringify({ type: 'device.code.paired', event_id: 'e2e', data: { object: { device_code: { id: 'not-ours', device_id: 'X' } } } });
  const urlFor = (base: string) => `${base}/api/square/webhook`;
  const headers = { Host: 'auth.hatch-app.dev', 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/json' };
  const { createHmac } = await import('node:crypto');
  const sign = (s: string) => createHmac('sha256', key!).update(urlFor('https://auth.hatch-app.dev') + s).digest('base64');

  const bad = await request.post('/api/square/webhook', { headers: { ...headers, 'x-square-hmacsha256-signature': 'nope' }, data: body });
  expect(bad.status()).toBe(401);
  const good = await request.post('/api/square/webhook', { headers: { ...headers, 'x-square-hmacsha256-signature': sign(body) }, data: body });
  expect(good.status()).toBe(200);
  // A changed body fails the same signature.
  const tampered = await request.post('/api/square/webhook', { headers: { ...headers, 'x-square-hmacsha256-signature': sign(body) }, data: body.replace('not-ours', 'other') });
  expect(tampered.status()).toBe(401);
});

test('pairing a card machine needs Square connected first', async ({ browser }) => {
  const kds = await (await browser.newContext({ storageState: 'tests/e2e/.auth/staff.json' })).newPage();
  await kds.goto('/kds');
  await kds.locator('[data-tap]').click();
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  await kds.locator('.kd', { hasText: 'E2E kiosk' }).getByRole('button', { name: 'Pair card machine' }).click();
  await expect(kds.locator('[data-toast]')).toContainText("Square isn't connected");
});

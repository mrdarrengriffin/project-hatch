import { expect, test, type Page } from '@playwright/test';
import { DEMO_PASSWORD, kdsPage, openKds, openKiosk, orderAtKiosk, ownerPage, ticket, ticketStatus } from './helpers';

const STAFF_PAGE = '/admin/settings/staff';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('the owner adds a manager, chooses what managers can do, and stops them signing in (D43)', async ({ browser }) => {
  test.setTimeout(60_000);
  const owner = await ownerPage(browser);
  const email = `manager-${Date.now()}@demo.test`;
  await owner.goto(STAFF_PAGE);
  const add = owner.locator('form', { has: owner.getByRole('heading', { name: 'Add someone' }) });
  await add.getByLabel('Name').fill('Mo Manager');
  await add.getByLabel('Email').fill(email);
  await add.getByLabel('Role').selectOption('manager');
  await add.getByLabel('Password').fill(DEMO_PASSWORD);
  await add.getByRole('button', { name: 'Add' }).click();
  await expect(owner.getByRole('status')).toHaveText('Created.');
  await expect(owner.locator(`[data-person="${email}"]`)).toContainText('Manager');

  // By default a manager sees reports but can't edit the menu.
  const manager = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await signIn(manager, email, DEMO_PASSWORD);
  await expect(manager).toHaveURL(/\/admin$/);
  await expect(manager.getByRole('link', { name: 'Reports' })).toBeVisible();
  await expect(manager.getByRole('link', { name: 'Items' })).toHaveCount(0);
  expect((await manager.request.get('/admin/items')).status()).toBe(403);
  expect((await manager.request.get(STAFF_PAGE)).status()).toBe(403);

  // The owner takes reports away from managers: the link and the page go, and Today hides takings.
  await owner.getByLabel('Managers: See takings and reports').uncheck();
  await owner.getByRole('button', { name: 'Save roles' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');
  await manager.goto('/admin');
  await expect(manager.getByRole('link', { name: 'Reports' })).toHaveCount(0);
  await expect(manager.getByText(/ taken/)).toHaveCount(0);
  expect((await manager.request.get('/admin/reports')).status()).toBe(403);
  // Back as it was.
  await owner.getByLabel('Managers: See takings and reports').check();
  await owner.getByRole('button', { name: 'Save roles' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');

  // Stopped: they're signed out on their next page and can't sign in again.
  const row = owner.locator(`[data-person="${email}"]`);
  await row.getByText('Change').click();
  await row.getByRole('button', { name: 'Stop Mo Manager signing in' }).click();
  await expect(owner.locator(`[data-person="${email}"]`)).toContainText('Can’t sign in');
  await manager.goto('/admin');
  await expect(manager).toHaveURL(/\/login/);
  await signIn(manager, email, DEMO_PASSWORD);
  await expect(manager.getByRole('alert')).toBeVisible();

  // The owner can't stop themself.
  const me = owner.locator('.person', { has: owner.getByText('You', { exact: true }) });
  await me.getByText('Change').click();
  await expect(me.getByRole('button', { name: /signing in/ })).toHaveCount(0);
});

test('the kitchen display follows its rules: no cancelling, refunds with a manager’s PIN, and a screen PIN (D43)', async ({ browser, page }) => {
  test.setTimeout(90_000);
  const owner = await ownerPage(browser);
  await owner.goto(STAFF_PAGE);
  // The owner gives themself a PIN and asks for one on KDS refunds; the KDS may no longer cancel orders.
  const me = owner.locator('.person', { has: owner.getByText('You', { exact: true }) });
  await me.getByText('Change').click();
  await me.getByLabel('PIN for refunds on the kitchen display').fill('4321');
  await me.getByRole('button', { name: 'Set PIN' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');
  await owner.getByLabel('Cancel orders').uncheck();
  await owner.getByLabel('Refunds need an owner’s or manager’s PIN').check();
  await owner.getByRole('button', { name: 'Save kitchen display' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');

  await openKiosk(page);
  const number = await orderAtKiosk(page, 'Cola');
  const kds = await kdsPage(browser);
  await openKds(kds);
  const t = ticket(kds, number);
  await t.getByRole('button', { name: 'More actions' }).click();
  const pop = kds.locator('[data-pop]');
  await expect(pop).not.toContainText('Cancel order');
  await expect(pop).toContainText('Needs an owner’s or manager’s PIN');
  await pop.getByRole('button', { name: 'Staff meal' }).click();
  // A wrong PIN is refused; the right one refunds.
  await kds.getByLabel('PIN').fill('0000');
  await kds.getByRole('button', { name: 'Refund', exact: true }).click();
  await expect(kds.locator('.kds-toast')).toContainText('That PIN isn’t right');
  await t.getByRole('button', { name: 'More actions' }).click();
  await pop.getByRole('button', { name: 'Staff meal' }).click();
  await kds.getByLabel('PIN').fill('4321');
  await kds.getByRole('button', { name: 'Refund', exact: true }).click();
  await expect(ticketStatus(t)).toContainText('Refunded');
  // The server enforces it too: a cancel from the KDS is refused.
  const res = await kds.request.post('/_actions/kds.void', { data: { orderId: 'x', reasonId: 'x' } });
  expect(res.status()).toBe(403);

  // A screen PIN: the KDS locks until it's entered, and can be locked again from its menu.
  await owner.getByLabel('Screen PIN').fill('2468');
  await owner.getByRole('button', { name: 'Set screen PIN' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');
  await kds.reload();
  await kds.locator('[data-tap]').click();
  await expect(kds.getByText('Kitchen display locked')).toBeVisible();
  expect((await kds.request.get('/api/kds/orders')).status()).toBe(423);
  await kds.getByLabel('PIN').fill('1111');
  await kds.getByRole('button', { name: 'Unlock' }).click();
  await expect(kds.getByRole('alert')).toContainText('That PIN isn’t right');
  await kds.getByLabel('PIN').fill('2468');
  await kds.getByRole('button', { name: 'Unlock' }).click();
  await expect(kds.locator('.kb-conn')).toHaveText('Live');
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: 'Lock screen' }).click();
  await expect(kds.getByText('Kitchen display locked')).toBeVisible();
  await kds.getByLabel('PIN').fill('2468');
  await kds.getByRole('button', { name: 'Unlock' }).click();
  await expect(kds.getByText('Kitchen display locked')).toBeHidden();

  // Back as it was for the other tests.
  await owner.getByRole('button', { name: 'Remove screen PIN' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');
  await owner.getByLabel('Cancel orders').check();
  await owner.getByLabel('Refunds need an owner’s or manager’s PIN').uncheck();
  await owner.getByRole('button', { name: 'Save kitchen display' }).click();
  await expect(owner.getByRole('status')).toHaveText('Saved.');
});

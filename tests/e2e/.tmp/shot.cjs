const { chromium } = require('@playwright/test');
(async () => {
  const b = await chromium.launch(); const base = 'http://localhost:4321';
  const t = await (await b.newContext({ baseURL: base })).newPage();
  await t.goto('/kiosk/setup');
  const k = await (await b.newContext({ baseURL: base, viewport: { width: 1100, height: 700 } })).newPage();
  await k.goto('/login'); await k.getByLabel('Email').fill('staff@demo.test'); await k.getByLabel('Password').fill(process.env.PW); await k.getByRole('button', { name: 'Sign in' }).click(); await k.waitForURL(/kds/);
  await k.goto('/kds'); await k.click('[data-tap]'); await k.waitForTimeout(1000);
  await k.getByRole('button', { name: 'Notifications' }).click(); await k.waitForTimeout(300);
  await k.locator('.km-right').screenshot({ path: 'tests/e2e/.tmp/join.png' });
await b.close();
})();

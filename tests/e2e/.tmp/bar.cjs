const { chromium } = require('@playwright/test');
(async () => {
  const b = await chromium.launch();
  const k = await (await b.newContext({ baseURL: 'http://localhost:4321', viewport: { width: 1280, height: 400 } })).newPage();
  await k.goto('/login'); await k.getByLabel('Email').fill('staff@demo.test'); await k.getByLabel('Password').fill(process.env.PW); await k.getByRole('button', { name: 'Sign in' }).click(); await k.waitForURL(/kds/);
  await k.click('[data-tap]'); await k.waitForTimeout(1500);
  await k.locator('.kb').screenshot({ path: 'tests/e2e/.tmp/bar.png' });
  await k.locator('.kb-right').screenshot({ path: 'tests/e2e/.tmp/right.png' });
  await b.close();
})();

const { chromium } = require('@playwright/test');
(async () => {
  const b = await chromium.launch();
  const k = await (await b.newContext({ baseURL: 'http://localhost:4321' })).newPage();
  await k.goto('/login'); await k.getByLabel('Email').fill('staff@demo.test'); await k.getByLabel('Password').fill(process.env.PW); await k.getByRole('button', { name: 'Sign in' }).click(); await k.waitForURL(/kds/);
  await k.click('[data-tap]'); await k.waitForTimeout(1000);
  for (let i = 0; i < 0; i++) {
    await k.getByRole('button', { name: 'Notifications' }).click(); await k.waitForTimeout(300);
    await k.locator('.kj', { hasText: 'Front kiosk' }).first().locator('[data-reject]').click(); await k.waitForTimeout(800);
  }
  await k.getByRole('button', { name: 'Notifications' }).click(); await k.waitForTimeout(300);
  console.log(await k.locator('.kj .kj-name').allInnerTexts()); await b.close();
})();

import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests: `npm run e2e`. Starts its own dev server on :4322 with a fresh local database
 * (`.cloudflare/e2e-state`, reset and seeded on every run), so it can run beside `npm run dev` on :4321
 * without touching your data. Files run in order on one worker: they share that database, and the stock
 * test counts on what the earlier ones sold.
 */
const PORT = 4322;
export const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [['line']],
  // Most flows are long walks (kiosk → KDS → admin) on one dev server, run one at a time.
  timeout: 60_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: BASE_URL,
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'e2e',
      testMatch: /\.e2e\.ts$/,
      dependencies: ['setup'],
      // Every test's own page is the burger kiosk tablet enrolled in auth.setup.ts.
      use: { storageState: 'tests/e2e/.auth/kiosk.json' },
    },
  ],
  webServer: {
    command: `npm run e2e:db && npx astro dev --ignore-lock --port ${PORT} --host 127.0.0.1`,
    env: { HATCH_STATE_DIR: '.cloudflare/e2e-state' },
    url: `${BASE_URL}/kiosk`,
    // Always a fresh server and database, so every run starts from the same seed.
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});

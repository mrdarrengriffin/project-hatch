// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Truck tablets (KDS, kiosk admin) should stay signed in across a few shifts.
const SESSION_SECONDS = 14 * 24 * 60 * 60;

/** Set by playwright.config.ts for the end-to-end server. */
const E2E_STATE = process.env.HATCH_STATE_DIR;

export default defineConfig({
  output: 'server',
  // `npm run e2e` runs a second dev server on its own local state, so tests never touch your dev data.
  adapter: cloudflare(E2E_STATE ? { persistState: { path: E2E_STATE } } : {}),
  server: { host: true },
  // Separate Vite cache for the e2e server, so it can run beside `npm run dev`.
  ...(E2E_STATE && { vite: { cacheDir: 'node_modules/.vite-e2e' } }),
  // Menu photo uploads go through form actions. The admin shrinks photos in the browser first; this is the
  // ceiling for when it can't (the server still rejects photos over 5 MB).
  security: { actionBodySizeLimit: 6 * 1024 * 1024 },
  session: {
    ttl: SESSION_SECONDS,
    cookie: { name: 'hatch-session', maxAge: SESSION_SECONDS },
  },
});

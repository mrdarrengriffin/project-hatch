// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Truck tablets (KDS, kiosk admin) should stay signed in across a few shifts.
const SESSION_SECONDS = 14 * 24 * 60 * 60;

export default defineConfig({
  output: 'server',
  adapter: cloudflare(),
  server: { host: true },
  // Menu photo uploads go through form actions. The admin shrinks photos in the browser first; this is the
  // ceiling for when it can't (the server still rejects photos over 5 MB).
  security: { actionBodySizeLimit: 6 * 1024 * 1024 },
  session: {
    ttl: SESSION_SECONDS,
    cookie: { name: 'hatch-session', maxAge: SESSION_SECONDS },
  },
});

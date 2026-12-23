// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Truck tablets (KDS, kiosk admin) should stay signed in across a few shifts.
const SESSION_SECONDS = 14 * 24 * 60 * 60;

/** Set by playwright.config.ts for the end-to-end server. */
const E2E_STATE = process.env.HATCH_STATE_DIR;

/**
 * The design lab (`public/lab/`, git-ignored and throwaway) is for `astro dev` only: builds leave it out, so it is never
 * deployed (it can hold work in progress and sample photos).
 */
const noLab = {
  name: 'no-lab-in-builds',
  hooks: {
    /** @param {{ dir: URL }} options */
    'astro:build:done': ({ dir }) => rmSync(fileURLToPath(new URL('lab/', dir)), { recursive: true, force: true }),
  },
};

/**
 * The dev tunnel delivers requests as plain http; `astro dev` trusts its forwarded host and protocol for its domain, so
 * pages, the login origin check and printer addresses see the real https address. **Never in a build:** the host picks
 * the business or the Console, so a visitor could claim another address and skip whatever guards it (D74).
 */
const devTunnel = {
  name: 'dev-tunnel',
  hooks: {
    /** @param {{ command: string, updateConfig: (config: object) => unknown }} options */
    'astro:config:setup': ({ command, updateConfig }) => {
      if (command === 'dev') updateConfig({ security: { allowedDomains: [{ hostname: '*.hatch-app.dev', protocol: 'https' }] } });
    },
  },
};

/**
 * Dev only: keeps the fonts when the dev server restarts itself (a settings file such as `.dev.vars` changed). Astro
 * empties its list of fonts as the old server closes, but the new server shares that list, so every font was a 404 until
 * the server was stopped and started. The list only needs emptying after a build. Seen in Astro 7; try without it after an update.
 */
/** @type {import('vite').Plugin} */
const keepFontsOnRestart = {
  name: 'keep-fonts-on-restart',
  apply: 'serve',
  configResolved(config) {
    const fonts = config.plugins.find((p) => p.name === 'astro:fonts');
    if (fonts) delete fonts.buildEnd;
  },
};

/**
 * `npm run dev` keeps Vite's prepared packages in a folder of its own, inside this checkout. Left in `node_modules/.vite`,
 * a build, a check or a second copy sharing `node_modules` could replace them under a running server, and every page
 * then failed until it was restarted.
 */
const devCache = {
  name: 'dev-cache',
  hooks: {
    /** @param {{ command: string, updateConfig: (config: object) => unknown }} options */
    'astro:config:setup': ({ command, updateConfig }) => {
      if (command === 'dev' && !E2E_STATE) updateConfig({ vite: { cacheDir: '.astro/vite' } });
    },
  },
};

export default defineConfig({
  output: 'server',
  integrations: [noLab, devTunnel, devCache],
  // `npm run e2e` runs a second dev server on its own local state, so tests never touch your dev data.
  adapter: cloudflare(E2E_STATE ? { persistState: { path: E2E_STATE } } : {}),
  server: { host: true, port: 4380 },
  // Astro's dev toolbar floats over the admin's bottom bar and the kiosk: off.
  devToolbar: { enabled: false },
  // Local test domains: *.hatch-app.dev through the Cloudflare Tunnel (https), *.hatch.test on the LAN (AdGuard
  // DNS), <slug>.localhost on this machine. Each subdomain is a business.
  vite: {
    plugins: [keepFontsOnRestart],
    // strictPort (Vite's, Astro's server has none): if the port is taken, stop with an error instead of quietly moving
    // to the next one (devices expect 4380).
    server: { allowedHosts: ['.hatch-app.dev', '.hatch.test', '.localhost'], strictPort: true },
    // Separate Vite cache for the e2e server, so it can run beside `npm run dev`.
    ...(E2E_STATE && { cacheDir: 'node_modules/.vite-e2e' }),
  },
  // Menu photo uploads go through form actions. The admin shrinks photos in the browser first; this is the
  // ceiling for when it can't (the server still rejects photos over 5 MB).
  security: {
    actionBodySizeLimit: 6 * 1024 * 1024,
    // Content Security Policy: browsers run only the scripts and styles Astro built (it adds their hashes to each
    // page), so injected code can't run. Inline style="" attributes stay allowed: the KDS and kiosk draw colours with
    // them. Not active under `astro dev`; check with a build and `astro preview` (D48). The build's warning that 'self'
    // doesn't reach style-src-attr is expected: attributes only need 'unsafe-inline'.
    csp: {
      // No other site may show Hatch in a frame, and a page can't be given another base address or a plug-in (D75).
      directives: ["base-uri 'self'", "object-src 'none'", "frame-ancestors 'self'"],
      styleDirective: { resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }] },
    },
  },
  // Fonts (D47), stored in the app so screens look right with no signal (licences beside the files). Astro serves them
  // from our own origin, preloads them and adds fallbacks sized to match, so text barely moves when they load.
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Public Sans',
      cssVariable: '--font-public-sans',
      fallbacks: ['system-ui', 'sans-serif'],
      options: { variants: [{ weight: '100 900', style: 'normal', src: ['./src/assets/fonts/public-sans-latin.woff2'] }] },
    },
    {
      // The kiosk's font (the working kiosk design): everything, from headings to prices.
      provider: fontProviders.local(),
      name: 'Inter',
      cssVariable: '--font-inter',
      fallbacks: ['system-ui', 'sans-serif'],
      options: { variants: [{ weight: '100 900', style: 'normal', src: ['./src/assets/fonts/inter-latin.woff2'] }] },
    },
    {
      provider: fontProviders.local(),
      name: 'Roboto Mono',
      cssVariable: '--font-roboto-mono',
      fallbacks: ['ui-monospace', 'monospace'],
      options: { variants: [{ weight: '100 700', style: 'normal', src: ['./src/assets/fonts/roboto-mono-latin.woff2'] }] },
    },
  ],
  // No Markdown in the app; Shiki's inline styles would also clash with the security policy (security.csp).
  markdown: { syntaxHighlight: false },
  session: {
    ttl: SESSION_SECONDS,
    cookie: { name: 'hatch-session', maxAge: SESSION_SECONDS },
  },
});

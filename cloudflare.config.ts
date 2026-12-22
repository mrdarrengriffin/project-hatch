import { bindings, defineConfig, exports, triggers } from 'cf/config';
// Custom entry: wraps Astro's handler and exports the KDS Durable Object + cron handler.
import * as entrypoint from './src/worker.ts' with { type: 'cf-worker' };

/**
 * Modes (#43): no mode is local development (`astro dev`, local D1, R2 and KV). `--mode test` is the test site on
 * Cloudflare: its own Worker, database and photo bucket (created on the first deploy), simulated payments, and only
 * named addresses routed to it: the Console at `hq.<domain>` and each business listed in TEST_BUSINESSES at
 * `<slug>.<domain>`; every other address on the domain is left alone (it may be a tunnel to a dev machine). The domain
 * and businesses are given when deploying, so they aren't written in this public repo:
 * `TEST_DOMAIN=<domain> TEST_BUSINESSES=<slug>,<slug> npx cf deploy --mode test`. Steps: docs/deploy.md.
 */
export default defineConfig(({ mode }) => {
  const test = mode === 'test';
  const domain = process.env.TEST_DOMAIN?.trim();
  const businesses = (process.env.TEST_BUSINESSES ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (test && !domain) throw new Error('Set TEST_DOMAIN to the test site’s domain (see docs/deploy.md).');
  const hosts = ['hq', ...businesses].map((h) => `${h}.${domain}`);
  // Simulated card payments (#52, A1): only the dev server, the test site, or a local build made with
  // SIMULATE_PAYMENTS=yes (for `npm run preview`). Every other build, production included, takes real payments.
  const simulated = test || mode === 'development' || process.env.SIMULATE_PAYMENTS === 'yes';
  return {
    worker: {
      name: test ? 'hatch-test' : 'hatch',
      compatibilityDate: '2026-12-08',
      compatibilityFlags: ['global_fetch_strictly_public'],
      entrypoint,
      env: {
        ASSETS: bindings.assets(),
        // Placeholder id for local dev; replace with the id from `cf d1 create hatch` before deploying.
        // The test site's database has no id here: the first deploy creates it (its id stays in Cloudflare).
        DB: test ? bindings.d1({ name: 'hatch-test' }) : bindings.d1({ name: 'hatch', id: '00000000-0000-4000-8000-00000000d1d1' }),
        // Phone orders per address per minute (#47, D70): a flood of orders from one address is turned away. The namespace
        // is any number unique in the Cloudflare account; the test site has its own.
        PHONE_ORDER_LIMIT: bindings.rateLimit({ namespace: test ? '4702' : '4701', simple: { limit: 5, period: 60 } }),
        // simulated (no card provider is called) or live; see `simulated` above.
        PAYMENTS_MODE: bindings.text(simulated ? 'simulated' : 'live'),
        // The Console's subdomain: `console` unless set (the test site's is `hq`).
        ...(test ? { CONSOLE_SUBDOMAIN: bindings.text('hq') } : {}),
        // The test site has no card provider or AI keys: it runs on simulated payments, and Cloudflare won't make a new
        // Worker until every declared secret is set. Code treats a missing secret as "not set up".
        ...(test ? {} : {
          // Hatch's Square app (D34): production and sandbox. Secrets: `.dev.vars` locally, Worker secrets in production.
          SQUARE_ENVIRONMENT: bindings.text('production'),
          SQUARE_APPLICATION_ID: bindings.secret(),
          SQUARE_APPLICATION_SECRET: bindings.secret(),
          SQUARE_WEBHOOK_SIGNATURE_KEY: bindings.secret(),
          SQUARE_SANDBOX_APPLICATION_ID: bindings.secret(),
          SQUARE_SANDBOX_APPLICATION_SECRET: bindings.secret(),
          SQUARE_SANDBOX_WEBHOOK_SIGNATURE_KEY: bindings.secret(),
          // Encrypts every card provider's tokens in D1 (openssl rand -base64 32); named from when Square was the only one.
          SQUARE_TOKEN_KEY: bindings.secret(),
        }),
        // Astro sessions + one-time KDS socket tickets. The adapter provisions it; declared here so it is typed.
        SESSION: bindings.kv(),
        // Menu photos (products and options). `IMAGES` is taken by the adapter for Cloudflare Images.
        MEDIA: bindings.r2({ name: test ? 'hatch-test-media' : 'hatch-media' }),
        ...(test ? {} : {
          // AI menu photos (D52): models run through Cloudflare's AI Gateway REST API. The token needs Workers AI: Edit
          // and AI Gateway: Read (for each request's cost from the gateway's logs).
          CLOUDFLARE_ACCOUNT_ID: bindings.secret(),
          CLOUDFLARE_AI_TOKEN: bindings.secret(),
        }),
        AI_GATEWAY: bindings.text('default'),
      },
      exports: {
        default: exports.worker(),
        TruckHub: exports.durableObject({ storage: 'sqlite' }),
      },
      // The test site answers on its named addresses, not on workers.dev, whose one address can't name a business.
      ...(test ? { workersDev: false } : {}),
      triggers: [
        ...(test ? hosts.map((h) => triggers.fetch({ pattern: `${h}/*`, zone: domain })) : []),
        // The scheduled jobs (`src/modules/jobs/`); keep EVERY_MINUTES in `src/modules/jobs/rules.ts` in step.
        triggers.scheduled({ schedule: '*/5 * * * *' }),
      ],
      // Logs and traces (#41, D66): every log line goes to Workers Logs (7 days); Hatch keeps warnings and errors itself.
      // Traces sample a tenth of requests; query strings are left out, as they can hold pairing codes.
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: { enabled: true, invocationLogs: true },
        traces: { enabled: true, headSamplingRate: 0.1 },
      },
    },
  };
});

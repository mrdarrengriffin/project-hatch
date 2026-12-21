import { bindings, defineConfig, exports, triggers } from 'cf/config';
// Custom entry: wraps Astro's handler and exports the KDS Durable Object + cron handler.
import * as entrypoint from './src/worker.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'hatch',
    compatibilityDate: '2026-12-08',
    compatibilityFlags: ['global_fetch_strictly_public'],
    entrypoint,
    env: {
      ASSETS: bindings.assets(),
      // Placeholder id for local dev; replace with the id from `cf d1 create hatch` before deploying.
      DB: bindings.d1({ name: 'hatch', id: '00000000-0000-4000-8000-00000000d1d1' }),
      // simulated (development: no card provider is called) or live.
      PAYMENTS_MODE: bindings.text('simulated'),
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
      // Astro sessions + one-time KDS socket tickets. The adapter provisions it; declared here so it is typed.
      SESSION: bindings.kv(),
      // Menu photos (products and options). `IMAGES` is taken by the adapter for Cloudflare Images.
      MEDIA: bindings.r2({ name: 'hatch-media' }),
      // AI menu photos (D52): models run through Cloudflare's AI Gateway REST API. The token needs Workers AI: Edit
      // and AI Gateway: Read (for each request's cost from the gateway's logs).
      CLOUDFLARE_ACCOUNT_ID: bindings.secret(),
      CLOUDFLARE_AI_TOKEN: bindings.secret(),
      AI_GATEWAY: bindings.text('default'),
    },
    exports: {
      default: exports.worker(),
      TruckHub: exports.durableObject({ storage: 'sqlite' }),
    },
    triggers: [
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
});

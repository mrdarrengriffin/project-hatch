import { env } from 'cloudflare:workers';

/**
 * Hatch's own Square app (D34): one registration on Square's developer dashboard, shared by every business. Each
 * business connects its own Square account to it (OAuth); these values only identify Hatch to Square. Set as
 * Worker secrets in production and in `.dev.vars` locally. Production and sandbox are separate Square apps, and a
 * brand can connect to either (sandbox = test mode, no real money).
 */
export type SquareEnvironment = 'production' | 'sandbox';

export interface SquareApp {
  environment: SquareEnvironment;
  applicationId: string;
  applicationSecret: string;
  webhookSignatureKey: string;
  /** API and OAuth host. */
  baseUrl: string;
}

const HOSTS: Record<SquareEnvironment, string> = {
  production: 'https://connect.squareup.com',
  sandbox: 'https://connect.squareupsandbox.com',
};

/** Unset or still the placeholder from the template `.dev.vars`. */
const missing = (v: unknown) => typeof v !== 'string' || !v || v === 'replace-me';

function read(name: string): string {
  const v = (env as unknown as Record<string, unknown>)[name];
  return missing(v) ? '' : (v as string);
}

export function squareApp(environment: SquareEnvironment): SquareApp | null {
  const p = environment === 'sandbox' ? 'SQUARE_SANDBOX_' : 'SQUARE_';
  const app = {
    environment,
    applicationId: read(`${p}APPLICATION_ID`),
    applicationSecret: read(`${p}APPLICATION_SECRET`),
    webhookSignatureKey: read(`${p}WEBHOOK_SIGNATURE_KEY`),
    baseUrl: HOSTS[environment],
  };
  return app.applicationId && app.applicationSecret ? app : null;
}

/** Which environments this server can connect brands to, for the admin (production first). */
export function availableEnvironments(): SquareEnvironment[] {
  return (['production', 'sandbox'] as const).filter((e) => squareApp(e) && tokenKey());
}

/** Base64 key (32 bytes) that encrypts each business's Square tokens at rest. */
export function tokenKey(): string {
  return read('SQUARE_TOKEN_KEY');
}

/**
 * What's missing, for a clear message in the admin instead of a failure mid-checkout. Names only, never values.
 */
export function missingConfig(environment: SquareEnvironment): string[] {
  const p = environment === 'sandbox' ? 'SQUARE_SANDBOX_' : 'SQUARE_';
  return [`${p}APPLICATION_ID`, `${p}APPLICATION_SECRET`, `${p}WEBHOOK_SIGNATURE_KEY`, 'SQUARE_TOKEN_KEY'].filter((n) => !read(n));
}

import { env } from 'cloudflare:workers';

/** On bare localhost in `astro dev`, serve this tenant so no hosts-file setup is needed. */
export const DEV_FALLBACK_TENANT: string | null = import.meta.env.DEV ? 'demo' : null;

/** Reserved subdomain for platform routes (card providers' OAuth return, webhooks); never a business's address. */
export const PLATFORM_SLUG = 'auth';

/** Reserved subdomain for the Console (issue #12): where the platform admin runs Hatch itself. */
export const CONSOLE_SLUG = 'console';

/** The test site (#43) asks search engines to leave it out: it can hold a real menu. Unset everywhere else. */
export function hiddenFromSearch(): boolean {
  return (env as unknown as Record<string, unknown>).HIDE_FROM_SEARCH === 'yes';
}

/**
 * `live` (the default): card payments go through the business's card provider (D49). `simulated`: no provider is
 * called, and a card payment completes from the kiosk's dev button; only the dev server and the test site are built
 * with it (`cloudflare.config.ts`, #52 A1), so a missing or mistyped setting can never mean pretend payments.
 */
export function paymentsMode(): 'simulated' | 'live' {
  return (env as unknown as Record<string, unknown>).PAYMENTS_MODE === 'simulated' ? 'simulated' : 'live';
}

/**
 * Base64 key (32 bytes) that encrypts every card provider's tokens at rest. The secret keeps the name it had when
 * Square was the only provider, so servers already set up need no change. Empty when unset or still the placeholder.
 */
export function providerTokenKey(): string {
  const v = (env as unknown as Record<string, unknown>).SQUARE_TOKEN_KEY;
  return typeof v === 'string' && v && v !== 'replace-me' ? v : '';
}

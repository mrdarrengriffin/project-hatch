import { env } from 'cloudflare:workers';

/** On bare localhost in `astro dev`, serve this tenant so no hosts-file setup is needed. */
export const DEV_FALLBACK_TENANT: string | null = import.meta.env.DEV ? 'demo' : null;

/**
 * Where anyone using the app can get its source (AGPL-3.0, section 13; #48). A deploy running changed code sets
 * `SOURCE_URL` to its own copy. The repository's name is on #35's list.
 */
export const SOURCE_URL: string =
  ((env as unknown as Record<string, unknown>).SOURCE_URL as string | undefined) || 'https://github.com/mrdarrengriffin/project-hatch';

/** Reserved subdomain for platform routes (card providers' OAuth return, webhooks); never a business's address. */
export const PLATFORM_SLUG = 'auth';

/**
 * Reserved subdomain for the Console (issue #12): where the platform admin runs Hatch itself. `console` unless the
 * deploy names another (the test site uses `hq`, as `console.<domain>` is taken there; D67).
 */
export const CONSOLE_SLUG: string = ((env as unknown as Record<string, unknown>).CONSOLE_SUBDOMAIN as string | undefined) || 'console';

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

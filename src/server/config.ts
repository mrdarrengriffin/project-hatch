import { env } from 'cloudflare:workers';

/** On bare localhost in `astro dev`, serve this tenant so no hosts-file setup is needed. */
export const DEV_FALLBACK_TENANT: string | null = import.meta.env.DEV ? 'demo' : null;

/** Reserved subdomain for platform routes (Square OAuth return, webhooks); never a business's address. */
export const PLATFORM_SLUG = 'auth';

/** Reserved subdomain for the Console (issue #12): where the platform admin runs Hatch itself. */
export const CONSOLE_SLUG = 'console';

/** `simulated` until the Square Terminal integration lands. */
export function paymentsMode(): 'simulated' | 'square' {
  return (env.PAYMENTS_MODE as string) === 'square' ? 'square' : 'simulated';
}

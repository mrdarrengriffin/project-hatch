import { env } from 'cloudflare:workers';

/** On bare localhost in `astro dev`, serve this tenant so no hosts-file setup is needed. */
export const DEV_FALLBACK_TENANT: string | null = import.meta.env.DEV ? 'demo' : null;

/** `simulated` until the Square Terminal integration lands. */
export function paymentsMode(): 'simulated' | 'square' {
  return (env.PAYMENTS_MODE as string) === 'square' ? 'square' : 'simulated';
}

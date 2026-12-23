/**
 * Stands in for `cloudflare:workers` when service tests run in Node (D69). `env.DB` is the test's local D1, set by
 * `startTestDb`; the screens' Durable Object does nothing; other bindings are absent unless a test sets them.
 */
export const env: Record<string, unknown> = { PAYMENTS_MODE: 'simulated' };

/** Live updates to the screens: accepted and dropped. */
export const exports = {
  TruckHub: {
    getByName: () => ({ broadcast: async () => {}, watch: async () => {}, fetch: async () => new Response(null) }),
  },
};

/** Work that outlives a request: the test awaits what it needs itself. */
export const waitUntil = () => {};

export class DurableObject {}

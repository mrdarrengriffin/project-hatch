import type { APIRoute } from 'astro';
import { POST as providerWebhook } from '../payments/[provider]/webhook';

/** Square's dashboard still has this address registered: the same as /api/payments/square/webhook (D49). */
export const POST: APIRoute = (context) => providerWebhook({ ...context, params: { provider: 'square' } });

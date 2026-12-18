import type { APIRoute } from 'astro';
import { GET as providerCallback } from '../../payments/[provider]/oauth/callback';

/** Square's dashboard still has this return address registered: the same as /api/payments/square/oauth/callback (D49). */
export const GET: APIRoute = (context) => providerCallback({ ...context, params: { provider: 'square' } });

import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { createSampleOrders } from '~/modules/orders/dev-samples';

/**
 * Dev only: put some believable orders on the KDS (`POST /api/dev/sample-orders?count=8`). Not printed, not charged.
 * Doesn't exist in a production build.
 */
export const POST: APIRoute = async ({ locals, url }) => {
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  const count = Math.min(30, Math.max(1, Number(url.searchParams.get('count')) || 8));
  const numbers = await createSampleOrders(ctxFrom(locals), count);
  return Response.json({ created: numbers.length, numbers });
};

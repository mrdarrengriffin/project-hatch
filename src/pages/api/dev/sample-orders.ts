import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { clearKitchen, createSampleOrders } from '~/modules/orders/dev-samples';

/**
 * Dev only: put some believable orders on the KDS (`POST /api/dev/sample-orders?count=8`). Not printed, not charged.
 * `?clear=1` first closes every open ticket (history kept). Doesn't exist in a production build.
 */
export const POST: APIRoute = async ({ locals, url }) => {
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  const ctx = ctxFrom(locals);
  const cleared = url.searchParams.get('clear') ? await clearKitchen(ctx) : 0;
  const count = Math.min(30, Math.max(0, Number(url.searchParams.get('count') ?? 8) || 0));
  const numbers = count ? await createSampleOrders(ctx, count) : [];
  return Response.json({ cleared, created: numbers.length, numbers });
};

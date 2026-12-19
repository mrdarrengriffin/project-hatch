import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { businessDate } from '~/server/time';
import { clearKitchen, createSampleHistory, createSampleOrders, deleteOrders, deleteSampleHistory } from '~/modules/orders/dev-samples';

/**
 * Dev only: put some believable orders on the KDS (`POST /api/dev/sample-orders?count=8`). Not printed, not charged.
 * `?clear=1` first closes every open ticket (history kept). `?history=28` instead adds that many days of finished
 * lunchtime orders, for the waiting time to learn from (#16). Doesn't exist in a production build.
 */

/**
 * Dev only: `DELETE /api/dev/sample-orders?numbers=3-10` deletes today's orders with those numbers, for good;
 * `?history=1` deletes every sample-history order (and what the waiting time learned).
 */
export const DELETE: APIRoute = async ({ locals, url }) => {
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  if (url.searchParams.get('history')) return Response.json({ deleted: await deleteSampleHistory(ctxFrom(locals)) });
  const [from, to] = (url.searchParams.get('numbers') ?? '').split('-').map(Number);
  if (!from || !to || to < from || to - from > 100) return Response.json({ error: 'numbers=FROM-TO' }, { status: 400 });
  const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const deleted = await deleteOrders(ctxFrom(locals), url.searchParams.get('date') ?? businessDate(), numbers);
  return Response.json({ deleted });
};

export const POST: APIRoute = async ({ locals, url }) => {
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  const ctx = ctxFrom(locals);
  const days = Math.min(60, Math.max(0, Number(url.searchParams.get('history') ?? 0) || 0));
  if (days) return Response.json({ created: await createSampleHistory(ctx, days) });
  const cleared = url.searchParams.get('clear') ? await clearKitchen(ctx) : 0;
  const count = Math.min(30, Math.max(0, Number(url.searchParams.get('count') ?? 8) || 0));
  const numbers = count ? await createSampleOrders(ctx, count) : [];
  return Response.json({ cleared, created: numbers.length, numbers });
};

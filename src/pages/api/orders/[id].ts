import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { getOrder } from '~/modules/orders/service';

/** Polled by the kiosk while the customer pays. Public: no lines or names, just the outcome and number. */
export const GET: APIRoute = async ({ params, locals }) => {
  const order = await getOrder(ctxFrom(locals), params.id ?? '');
  if (!order) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json(
    { id: order.id, paymentState: order.paymentState, number: order.number, totalPence: order.totalPence },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

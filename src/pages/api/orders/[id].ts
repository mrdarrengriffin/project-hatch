import type { APIRoute } from 'astro';
import { getDb } from '../../../server/db';
import { getOrder } from '../../../server/orders/orders';

/** Polled by the kiosk while the customer pays. */
export const GET: APIRoute = async ({ params, locals }) => {
  const order = await getOrder(getDb(), locals.tenant.id, params.id ?? '');
  if (!order) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json(
    { id: order.id, paymentState: order.paymentState, number: order.number, totalPence: order.totalPence },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

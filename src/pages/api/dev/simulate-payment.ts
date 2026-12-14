import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { paymentsMode } from '../../../server/config';
import { getDb } from '../../../server/db';
import { markOrderFailed, markOrderPaid } from '../../../server/orders/orders';

const body = z.object({ orderId: z.string().min(1), outcome: z.enum(['paid', 'failed', 'cancelled']) });

/**
 * Stand-in for Square's `terminal.checkout.updated` webhook while payments are simulated.
 * Only exists in simulated mode; the real webhook route verifies Square's signature.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (paymentsMode() !== 'simulated') return new Response('Not found', { status: 404 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'bad_request' }, { status: 400 });

  const { orderId, outcome } = parsed.data;
  const db = getDb();
  if (outcome === 'paid') await markOrderPaid(db, locals.tenant.id, orderId, `sim_${orderId}`);
  else await markOrderFailed(db, locals.tenant.id, orderId, outcome);
  return Response.json({ ok: true });
};

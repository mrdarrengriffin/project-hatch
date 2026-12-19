import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { getOrder } from '~/modules/orders/service';
import { syncTerminalPayment } from '~/modules/payments/service';
import { reportProblem } from '~/modules/problems/service';

/** Polled by the kiosk while the customer pays. Public: no lines or names, just the outcome and number. */
export const GET: APIRoute = async ({ params, locals }) => {
  const ctx = ctxFrom(locals);
  // Backup for a slow or lost provider webhook: asks the card provider directly, at most every few seconds (D37).
  await syncTerminalPayment(ctx, params.id ?? '').catch((err) => reportProblem(ctx.db, ctx.tenantId, 'payments', 'Checking a card payment with the card provider failed', err));
  const order = await getOrder(ctx, params.id ?? '');
  if (!order) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json(
    { id: order.id, paymentState: order.paymentState, number: order.number, totalPence: order.totalPence },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

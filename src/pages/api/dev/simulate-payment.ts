import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { paymentsMode } from '~/server/config';
import { ctxFrom } from '~/server/context';
import { completeTerminalPayment, failTerminalPayment, listPayments } from '~/modules/payments/service';

const body = z.object({ orderId: z.string().min(1), outcome: z.enum(['paid', 'failed', 'cancelled']), tipPence: z.number().int().min(0).default(0) });

/**
 * Stand-in for Square's `terminal.checkout.updated` webhook while payments are simulated.
 * Only exists in simulated mode; the real webhook route verifies Square's signature.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (paymentsMode() !== 'simulated') return new Response('Not found', { status: 404 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'bad_request' }, { status: 400 });
  const { orderId, outcome, tipPence } = parsed.data;
  const ctx = ctxFrom(locals);
  // Only payments the simulator started: never a real Square checkout (D37).
  const sim = (await listPayments(ctx, orderId)).some((p) => p.tender === 'card_terminal' && p.state === 'pending' && p.squareCheckoutId?.startsWith('sim_'));
  if (!sim) return Response.json({ error: 'not_simulated' }, { status: 404 });
  if (outcome === 'paid') await completeTerminalPayment(ctx, orderId, `sim_${orderId}`, tipPence);
  else await failTerminalPayment(ctx, orderId, outcome);
  return Response.json({ ok: true });
};

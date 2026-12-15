import { and, eq, inArray } from 'drizzle-orm';
import { orderEvents, orders, payments, refunds } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { paymentsMode } from '~/server/config';
import { notifyTruck } from '~/modules/live/notify';
import { eventValues, getOrder, markOrderFailed, placeOrder, type Order } from '~/modules/orders/service';

export type Payment = typeof payments.$inferSelect;

export interface TerminalCheckout {
  mode: 'simulated' | 'square';
  paymentId: string;
  checkoutId: string;
}

/**
 * Start card payment on the kiosk's terminal. The result never comes back here: it arrives later by webhook
 * (or the simulator), which completes the payment and sends the order to the kitchen.
 */
export async function startTerminalPayment(ctx: Ctx, order: Order): Promise<TerminalCheckout> {
  if (paymentsMode() !== 'simulated') {
    // Square Terminal API (POST /v2/terminals/checkouts) with the brand's connection goes here.
    throw new Error('Square Terminal payments are not implemented yet');
  }
  const [payment] = await ctx.db
    .insert(payments)
    .values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'card_terminal', amountPence: order.totalPence, deviceId: order.deviceId, squareCheckoutId: `sim_${order.id}` })
    .returning();
  return { mode: 'simulated', paymentId: payment!.id, checkoutId: payment!.squareCheckoutId! };
}

/** Webhook (or simulator): the terminal checkout finished. Idempotent. */
export async function completeTerminalPayment(ctx: Ctx, orderId: string, providerPaymentId: string, tipPence = 0) {
  const [payment] = await ctx.db
    .update(payments)
    .set({ state: 'completed', squarePaymentId: providerPaymentId, tipPence, completedAt: new Date() })
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')))
    .returning();
  if (!payment) return getOrder(ctx, orderId);
  if (tipPence) await ctx.db.update(orders).set({ tipPence }).where(eq(orders.id, orderId));
  await ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, 'paid', { tender: 'card_terminal', amountPence: payment.amountPence, tipPence }));
  return placeOrder(ctx, orderId, 'paid');
}

export async function failTerminalPayment(ctx: Ctx, orderId: string, state: 'failed' | 'cancelled') {
  await ctx.db
    .update(payments)
    .set({ state })
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')));
  await markOrderFailed(ctx, orderId);
}

/** Customer chose cash: the order goes to the kitchen now, pinned on the KDS until staff collect the money. */
export async function payByCash(ctx: Ctx, order: Order): Promise<Order> {
  await ctx.db.insert(payments).values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'cash', amountPence: order.totalPence, deviceId: order.deviceId });
  return placeOrder(ctx, order.id, 'awaiting_cash');
}

/** KDS "Collected": the cash is in the till; the order joins the normal queue. */
export async function collectCash(ctx: Ctx, orderId: string) {
  const order = await getOrder(ctx, orderId);
  if (!order) throw notFound('Order');
  if (order.paymentState !== 'awaiting_cash') throw new AppError('There is no cash to collect on that order.', 'conflict');
  const [payment] = await ctx.db
    .update(payments)
    .set({ state: 'completed', collectedBy: ctx.user?.id ?? null, completedAt: new Date() })
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'cash'), eq(payments.state, 'pending')))
    .returning();
  if (!payment) throw new AppError('There is no cash to collect on that order.', 'conflict');
  await ctx.db.batch([
    ctx.db.update(orders).set({ paymentState: 'paid' }).where(and(eq(orders.id, orderId), eq(orders.paymentState, 'awaiting_cash'))),
    ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, 'cash_collected', { amountPence: payment.amountPence })),
  ]);
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId });
}

export async function listPayments(ctx: Ctx, orderId: string): Promise<Payment[]> {
  return ctx.db.select().from(payments).where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId)));
}

/**
 * Give `amountPence` back across the order's completed payments (card first, as Square would, then cash).
 * Cash still pending is cancelled instead. Simulated card refunds complete at once; Square's will complete by
 * webhook. Returns the refunded amount.
 */
export async function refundPayments(ctx: Ctx, orderId: string, amountPence: number, adjustmentId: string): Promise<number> {
  const pays = await listPayments(ctx, orderId);
  for (const p of pays.filter((p) => p.state === 'pending' && p.tender === 'cash')) {
    await ctx.db.update(payments).set({ state: 'cancelled' }).where(eq(payments.id, p.id));
  }
  const refunded = await refundsFor(ctx, pays.map((p) => p.id));
  let left = amountPence;
  const done = pays.filter((p) => p.state === 'completed').sort((a, b) => (a.tender === 'cash' ? 1 : 0) - (b.tender === 'cash' ? 1 : 0));
  for (const p of done) {
    if (left <= 0) break;
    const already = refunded.filter((r) => r.paymentId === p.id && r.state !== 'failed').reduce((s, r) => s + r.amountPence, 0);
    const take = Math.min(left, p.amountPence - already);
    if (take <= 0) continue;
    if (p.tender !== 'cash' && paymentsMode() !== 'simulated') {
      // Square refund (POST /v2/refunds) goes here; it completes by webhook.
      throw new Error('Square refunds are not implemented yet');
    }
    await ctx.db.insert(refunds).values({ tenantId: ctx.tenantId, paymentId: p.id, adjustmentId, amountPence: take, state: 'completed' });
    left -= take;
  }
  return amountPence - left;
}

async function refundsFor(ctx: Ctx, paymentIds: string[]) {
  if (!paymentIds.length) return [];
  return ctx.db.select().from(refunds).where(and(eq(refunds.tenantId, ctx.tenantId), inArray(refunds.paymentId, paymentIds)));
}

/** Money taken and not yet refunded. */
export async function refundableAmount(ctx: Ctx, orderId: string): Promise<number> {
  const pays = (await listPayments(ctx, orderId)).filter((p) => p.state === 'completed');
  if (!pays.length) return 0;
  const refunded = await refundsFor(ctx, pays.map((p) => p.id));
  const ids = new Set(pays.map((p) => p.id));
  const back = refunded.filter((r) => ids.has(r.paymentId) && r.state !== 'failed').reduce((s, r) => s + r.amountPence, 0);
  return pays.reduce((s, p) => s + p.amountPence, 0) - back;
}

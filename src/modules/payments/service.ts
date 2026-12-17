import { and, eq, inArray, lt } from 'drizzle-orm';
import { orderEvents, orders, payments, refunds, tenants } from '~/db/schema';
import { ctxForTenant, type Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { notifyTruck } from '~/modules/live/notify';
import { eventValues, getOrder, markOrderFailed, placeOrder, type Order } from '~/modules/orders/service';
import { getSettings } from '~/modules/settings/service';
import { paymentSettings } from '~/modules/settings/groups';
import { cancelTerminalCheckout, createTerminalCheckout, getPayment, getRefund, getTerminalCheckout, refundPayment, SquareError, type TerminalCheckout as SquareCheckout } from '~/providers/payments/square/api';
import { squareAccess } from './connections';
import { activeTerminal, cardSimulated } from './terminals';
import { reportProblem } from '~/modules/problems/service';

export type Payment = typeof payments.$inferSelect;

export interface TerminalCheckout {
  mode: 'simulated' | 'square';
  paymentId: string;
  checkoutId: string;
}

/**
 * Start card payment on the kiosk's card machine (D37). With a paired Square Terminal, Hatch creates a Terminal
 * checkout; the result comes back by webhook (or `syncTerminalPayment` when the kiosk asks), which completes the
 * payment and sends the order to the kitchen. Without one, development uses the simulator.
 */
export async function startTerminalPayment(ctx: Ctx, order: Order): Promise<TerminalCheckout> {
  const terminal = order.deviceId ? await activeTerminal(ctx, order.deviceId) : null;
  if (terminal?.externalId) {
    const { app, token, currency } = await squareAccess(ctx, order.brandId);
    const pay = await getSettings(ctx, paymentSettings, { brandId: order.brandId });
    const [payment] = await ctx.db
      .insert(payments)
      .values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'card_terminal', amountPence: order.totalPence, deviceId: order.deviceId })
      .returning();
    let checkout;
    try {
      checkout = await createTerminalCheckout(app, token, {
        // The payment row's id: a retried request can never charge twice.
        idempotencyKey: payment!.id,
        amountPence: order.totalPence,
        currency,
        deviceId: terminal.externalId,
        referenceId: order.id,
        note: order.customerName ? `Kiosk order for ${order.customerName}` : 'Kiosk order',
        allowTipping: pay.terminalTipping,
        skipReceiptScreen: !pay.terminalReceiptPrompt,
      });
    } catch (e) {
      await ctx.db.update(payments).set({ state: 'failed' }).where(eq(payments.id, payment!.id));
      throw new AppError(e instanceof SquareError ? `The card machine couldn't start the payment: ${e.message}` : "Couldn't reach Square. Please try again or pay at the window.", 'conflict');
    }
    await ctx.db.update(payments).set({ squareCheckoutId: checkout.id }).where(eq(payments.id, payment!.id));
    return { mode: 'square', paymentId: payment!.id, checkoutId: checkout.id };
  }
  if (!(await cardSimulated(ctx))) throw new AppError('This kiosk has no card machine. Please pay at the window.', 'conflict');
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

/**
 * Apply what Square says about a Terminal checkout (webhook or a direct check). Completed: record the payment (with
 * any tip) and send the order to the kitchen. Cancelled (customer, timeout, or the kiosk's Cancel): the order fails
 * and the kiosk offers the basket again. Anything else: still in progress. Idempotent.
 */
export async function settleCheckout(ctx: Ctx, payment: Payment, checkout: SquareCheckout) {
  if (payment.state !== 'pending') return;
  if (checkout.status === 'COMPLETED' && checkout.payment_ids?.[0]) {
    const squarePaymentId = checkout.payment_ids[0];
    let tipPence = 0;
    try {
      const { app, token } = await squareAccess(ctx, payment.brandId);
      tipPence = (await getPayment(app, token, squarePaymentId)).tip_money?.amount ?? 0;
    } catch (err) {
      await reportProblem(ctx.db, ctx.tenantId, 'payments', 'Reading the tip from Square failed (payment recorded without it)', err);
    }
    await completeTerminalPayment(ctx, payment.orderId, squarePaymentId, tipPence);
  } else if (checkout.status === 'CANCELED') {
    await failTerminalPayment(ctx, payment.orderId, 'cancelled');
  }
}

/** How often the kiosk's status checks may ask Square directly (the webhook normally gets there first). */
const CHECK_EVERY_MS = 4000;

/**
 * The kiosk asked how its card payment is going: if Square's webhook hasn't settled it after a few seconds, ask
 * Square directly (at most every few seconds per payment). Covers a slow or lost webhook on a weak connection.
 */
export async function syncTerminalPayment(ctx: Ctx, orderId: string) {
  const [payment] = await ctx.db
    .select()
    .from(payments)
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')));
  if (!payment?.squareCheckoutId || payment.squareCheckoutId.startsWith('sim_')) return;
  const now = Date.now();
  if (now - payment.createdAt.getTime() < CHECK_EVERY_MS || (payment.checkedAt && now - payment.checkedAt.getTime() < CHECK_EVERY_MS)) return;
  await ctx.db.update(payments).set({ checkedAt: new Date(now) }).where(eq(payments.id, payment.id));
  const { app, token } = await squareAccess(ctx, payment.brandId);
  await settleCheckout(ctx, payment, await getTerminalCheckout(app, token, payment.squareCheckoutId));
}

/** The customer tapped Cancel on the kiosk: cancel on the Terminal. Square's answer settles the order. */
export async function cancelTerminalPayment(ctx: Ctx, orderId: string) {
  const [payment] = await ctx.db
    .select()
    .from(payments)
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')));
  if (!payment?.squareCheckoutId) return;
  if (payment.squareCheckoutId.startsWith('sim_')) return failTerminalPayment(ctx, orderId, 'cancelled');
  const { app, token } = await squareAccess(ctx, payment.brandId);
  try {
    await settleCheckout(ctx, payment, await cancelTerminalCheckout(app, token, payment.squareCheckoutId));
  } catch (e) {
    // Too late to cancel (the customer is paying): the payment will settle as it lands.
    if (!(e instanceof SquareError)) throw e;
  }
}

/** Webhook `terminal.checkout.updated` (platform route): the payment it's about, wherever it belongs. */
export async function paymentByCheckout(db: Ctx['db'], checkoutId: string): Promise<Payment | null> {
  return (await db.query.payments.findFirst({ where: eq(payments.squareCheckoutId, checkoutId) })) ?? null;
}

/** Customer chose cash: the order goes to the kitchen now, pinned on the KDS until staff collect the money. */
export async function payByCash(ctx: Ctx, order: Order, opts: { print?: boolean } = {}): Promise<Order> {
  await ctx.db.insert(payments).values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'cash', amountPence: order.totalPence, deviceId: order.deviceId });
  return placeOrder(ctx, order.id, 'awaiting_cash', opts);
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

/** Refunds worked out and, for card payments, already accepted by Square: saved once the adjustment exists. */
export interface PreparedRefunds {
  cancelCash: string[];
  rows: { id: string; paymentId: string; amountPence: number; state: 'pending' | 'completed'; squareRefundId: string | null }[];
}

/**
 * Give `amountPence` back across the order's completed payments (card first, as Square would, then cash); cash
 * still pending is cancelled instead. Card refunds go to Square **first**, so if Square refuses nothing is recorded
 * and staff see Square's reason (D38). Square's PENDING refunds complete by the `refund.updated` webhook. Only the
 * simulator's own payments are refunded without Square: Hatch never records a card refund that didn't happen.
 */
export async function prepareRefunds(ctx: Ctx, orderId: string, amountPence: number, reason: string): Promise<PreparedRefunds> {
  const pays = await listPayments(ctx, orderId);
  const prepared: PreparedRefunds = { cancelCash: pays.filter((p) => p.state === 'pending' && p.tender === 'cash').map((p) => p.id), rows: [] };
  const refunded = await refundsFor(ctx, pays.map((p) => p.id));
  let left = amountPence;
  const done = pays.filter((p) => p.state === 'completed').sort((a, b) => (a.tender === 'cash' ? 1 : 0) - (b.tender === 'cash' ? 1 : 0));
  for (const p of done) {
    if (left <= 0) break;
    const already = refunded.filter((r) => r.paymentId === p.id && r.state !== 'failed').reduce((s, r) => s + r.amountPence, 0);
    const take = Math.min(left, p.amountPence - already);
    if (take <= 0) continue;
    const id = crypto.randomUUID();
    if (p.tender === 'cash' || p.squareCheckoutId?.startsWith('sim_')) {
      prepared.rows.push({ id, paymentId: p.id, amountPence: take, state: 'completed', squareRefundId: null });
    } else if (p.squarePaymentId) {
      const { app, token, currency } = await squareAccess(ctx, p.brandId);
      let r;
      try {
        // The refund row's id as the idempotency key: retrying never refunds twice.
        r = await refundPayment(app, token, { idempotencyKey: id, paymentId: p.squarePaymentId, amountPence: take, currency, reason });
      } catch (e) {
        throw new AppError(e instanceof SquareError ? `Square didn't refund it: ${e.message}` : "Couldn't reach Square, so nothing was refunded. Please try again.", 'conflict');
      }
      if (r.status === 'FAILED' || r.status === 'REJECTED') throw new AppError(`Square ${r.status === 'REJECTED' ? 'rejected' : "couldn't complete"} the refund, so nothing was refunded.`, 'conflict');
      prepared.rows.push({ id, paymentId: p.id, amountPence: take, state: r.status === 'COMPLETED' ? 'completed' : 'pending', squareRefundId: r.id });
    } else {
      throw new AppError('This card payment has no Square record, so Hatch can’t refund it. Refund it in Square.', 'conflict');
    }
    left -= take;
  }
  return prepared;
}

/** Save prepared refunds against their adjustment. */
export async function saveRefunds(ctx: Ctx, prepared: PreparedRefunds, adjustmentId: string) {
  for (const id of prepared.cancelCash) await ctx.db.update(payments).set({ state: 'cancelled' }).where(eq(payments.id, id));
  if (prepared.rows.length) await ctx.db.insert(refunds).values(prepared.rows.map((r) => ({ ...r, tenantId: ctx.tenantId, adjustmentId })));
}

/** Webhook `refund.updated` (platform route): a Square refund completed or failed. */
export async function refundUpdated(db: Ctx['db'], squareRefundId: string, status: string): Promise<{ tenantId: string; brandId: string } | null> {
  const state = status === 'COMPLETED' ? 'completed' : status === 'FAILED' || status === 'REJECTED' ? 'failed' : null;
  if (!state) return null;
  const [row] = await db.update(refunds).set({ state }).where(eq(refunds.squareRefundId, squareRefundId)).returning();
  if (!row) return null;
  const pay = await db.query.payments.findFirst({ where: eq(payments.id, row.paymentId) });
  return pay ? { tenantId: row.tenantId, brandId: pay.brandId } : null;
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

/**
 * Backup for Square's `refund.updated` webhook (D38): ask Square about card refunds still pending after a few
 * seconds. Run when the KDS's Recent orders loads (for its orders) and by the cron (for everything).
 */
export async function syncPendingRefunds(ctx: Ctx, orderIds?: string[]): Promise<number> {
  const conditions = [eq(refunds.tenantId, ctx.tenantId), eq(refunds.state, 'pending'), lt(refunds.createdAt, new Date(Date.now() - 5000))];
  const rows = await ctx.db.select({ refund: refunds, payment: payments }).from(refunds).innerJoin(payments, eq(payments.id, refunds.paymentId)).where(and(...conditions));
  let changed = 0;
  for (const { refund, payment } of rows) {
    if (!refund.squareRefundId || (orderIds && !orderIds.includes(payment.orderId))) continue;
    try {
      const { app, token } = await squareAccess(ctx, payment.brandId);
      const r = await getRefund(app, token, refund.squareRefundId);
      if (await refundUpdated(ctx.db, r.id, r.status)) changed++;
      else console.log('square: refund still', r.status, refund.id);
    } catch (err) {
      await reportProblem(ctx.db, ctx.tenantId, 'payments', 'Checking a refund with Square failed', err);
    }
  }
  return changed;
}

/** Cron: every business's card refunds still pending after a minute (missed or slow webhooks). */
export async function syncAllPendingRefunds(db: Ctx['db']): Promise<number> {
  const due = await db.selectDistinct({ tenantId: refunds.tenantId }).from(refunds).where(and(eq(refunds.state, 'pending'), lt(refunds.createdAt, new Date(Date.now() - 60_000))));
  let n = 0;
  for (const { tenantId } of due) {
    const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
    if (tenant) n += await syncPendingRefunds(ctxForTenant(db, tenant));
  }
  return n;
}

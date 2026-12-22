import { and, eq, inArray, lt } from 'drizzle-orm';
import { need, paymentProvider } from '~/providers/payments';
import { orderEvents, orders, payments, refunds, tenants } from '~/db/schema';
import { ctxForTenant, type Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { notifyTruck } from '~/modules/live/notify';
import { eventValues, getOrder, markOrderFailed, placeOrder, PLACED_STATES, type Order } from '~/modules/orders/service';
import { getSettings } from '~/modules/settings/service';
import { paymentSettings } from '~/modules/settings/groups';
import { ProviderError, type CheckoutResult, type ProviderId, type RefundResult } from '~/providers/payments/types';
import { providerAccess } from './connections';
import { activeTerminal, cardSimulated } from './terminals';
import { reportProblem } from '~/modules/problems/service';
import { log } from '~/server/log';

export type Payment = typeof payments.$inferSelect;

export interface TerminalCheckout {
  /** `standalone`: no checkout to wait for; the order is in the kitchen as card due, and `number` is its number. */
  mode: 'simulated' | 'provider' | 'standalone';
  paymentId: string;
  checkoutId: string;
  number?: number | null;
}

const simulated = (p: Pick<Payment, 'provider'>) => p.provider === 'simulator';
/** The provider a card payment went through (card payments from before D49 were all Square's). */
const providerOf = (p: Pick<Payment, 'provider'>) => p.provider ?? 'square';
/** A card payment on a standalone card machine: no link to Hatch, staff tap Paid (D49). */
const standaloneCard = (p: Pick<Payment, 'tender' | 'provider'>) =>
  p.tender === 'card_terminal' && paymentProvider(providerOf(p))?.capabilities.cardMachines?.level === 'standalone';
/** Money still to take at the window: cash, or a standalone card machine. */
const dueAtWindow = (p: Pick<Payment, 'tender' | 'provider' | 'state'>) => p.state === 'pending' && (p.tender === 'cash' || standaloneCard(p));

/**
 * Start card payment on the kiosk's card machine (D37, D49). With a paired card machine, Hatch asks the provider to
 * start a checkout on it; the result comes back by webhook (or `syncTerminalPayment` when the kiosk asks), which
 * completes the payment and sends the order to the kitchen. Without one, development uses the simulator.
 */
export async function startTerminalPayment(ctx: Ctx, order: Order): Promise<TerminalCheckout> {
  const terminal = order.deviceId ? await activeTerminal(ctx, order.deviceId) : null;
  // A standalone card machine (D49): like cash, the order goes to the kitchen now as card due, and staff tap Paid
  // once the card has gone through on their own machine.
  const own = paymentProvider(terminal?.info?.provider ?? '');
  if (terminal && own?.capabilities.cardMachines?.level === 'standalone') {
    const [payment] = await ctx.db
      .insert(payments)
      .values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'card_terminal', amountPence: order.totalPence, deviceId: order.deviceId, provider: own.id })
      .returning();
    const placed = await placeOrder(ctx, order.id, 'awaiting_card');
    return { mode: 'standalone', paymentId: payment!.id, checkoutId: '', number: placed.number };
  }
  if (terminal?.externalId) {
    // The card machine's own provider (D49), which may not be the one in use for new card machines.
    const { provider, access } = await providerAccess(ctx, order.brandId, terminal.info?.provider ?? 'square');
    const pay = await getSettings(ctx, paymentSettings, { brandId: order.brandId });
    const [payment] = await ctx.db
      .insert(payments)
      .values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'card_terminal', amountPence: order.totalPence, deviceId: order.deviceId, provider: provider.id })
      .returning();
    let checkout;
    try {
      checkout = await need(provider, 'startCheckout')(access, {
        // The payment row's id: a retried request can never charge twice.
        idempotencyKey: payment!.id,
        amountPence: order.totalPence,
        deviceId: terminal.externalId,
        referenceId: order.id,
        note: order.customerName ? `Kiosk order for ${order.customerName}` : 'Kiosk order',
        allowTipping: pay.terminalTipping,
        skipReceiptScreen: !pay.terminalReceiptPrompt,
      });
    } catch (e) {
      await ctx.db.update(payments).set({ state: 'failed' }).where(eq(payments.id, payment!.id));
      throw new AppError(e instanceof ProviderError ? `The card machine couldn't start the payment: ${e.message}` : `Couldn't reach ${provider.name}. Please try again or pay at the window.`, 'conflict');
    }
    await ctx.db.update(payments).set({ providerCheckoutId: checkout.id }).where(eq(payments.id, payment!.id));
    return { mode: 'provider', paymentId: payment!.id, checkoutId: checkout.id };
  }
  if (!(await cardSimulated(ctx))) throw new AppError('This kiosk has no card machine. Please pay at the window.', 'conflict');
  const [payment] = await ctx.db
    .insert(payments)
    .values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'card_terminal', amountPence: order.totalPence, deviceId: order.deviceId, provider: 'simulator', providerCheckoutId: `sim_${order.id}` })
    .returning();
  return { mode: 'simulated', paymentId: payment!.id, checkoutId: payment!.providerCheckoutId! };
}

/** Webhook (or simulator): the terminal checkout finished. Idempotent. */
export async function completeTerminalPayment(ctx: Ctx, orderId: string, providerPaymentId: string, tipPence = 0) {
  const [payment] = await ctx.db
    .update(payments)
    .set({ state: 'completed', providerPaymentId, tipPence, completedAt: new Date() })
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')))
    .returning();
  if (!payment) {
    // Already recorded (a repeated webhook, or the kiosk's check). If the last attempt stopped before the order reached
    // the kitchen, this one finishes it (#49, A6).
    const done = await ctx.db.query.payments.findFirst({
      where: and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'completed')),
    });
    return done ? placePaid(ctx, orderId) : getOrder(ctx, orderId);
  }
  if (tipPence) await ctx.db.update(orders).set({ tipPence }).where(eq(orders.id, orderId));
  await ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, 'paid', { tender: 'card_terminal', amountPence: payment.amountPence, tipPence }));
  return placePaid(ctx, orderId);
}

/**
 * Send a card-paid order to the kitchen. If it can't go (the kiosk had already given up on it as failed), the money
 * was still taken: that's reported, so someone can serve or refund the customer (#49, A6).
 */
async function placePaid(ctx: Ctx, orderId: string) {
  const order = await placeOrder(ctx, orderId, 'paid');
  if (!PLACED_STATES.includes(order.paymentState)) {
    await reportProblem(ctx.db, ctx.tenantId, 'payments', `A card payment went through for an order that isn’t in the kitchen (it’s marked ${order.paymentState}): serve or refund the customer`);
  }
  return order;
}

export async function failTerminalPayment(ctx: Ctx, orderId: string, state: 'failed' | 'cancelled') {
  await ctx.db
    .update(payments)
    .set({ state })
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')));
  await markOrderFailed(ctx, orderId);
}

/**
 * Apply what the provider says about a checkout (webhook or a direct check). Completed: record the payment (with any
 * tip) and send the order to the kitchen. Cancelled (customer, timeout, or the kiosk's Cancel): the order fails and
 * the kiosk offers the basket again. Pending: still in progress. Idempotent.
 */
export async function settleCheckout(ctx: Ctx, payment: Payment, checkout: CheckoutResult) {
  // Recorded already: make sure its order reached the kitchen (a failure part-way last time), then nothing more (#49, A6).
  if (payment.state === 'completed' && checkout.status === 'completed') return void (await completeTerminalPayment(ctx, payment.orderId, checkout.paymentId));
  if (payment.state !== 'pending') return;
  if (checkout.status === 'completed') {
    let tipPence = 0;
    try {
      const { provider, access } = await providerAccess(ctx, payment.brandId, providerOf(payment));
      if (provider.capabilities.cardMachines?.tipping) tipPence = await need(provider, 'tipOn')(access, checkout.paymentId);
    } catch (err) {
      await reportProblem(ctx.db, ctx.tenantId, 'payments', 'Reading the tip from the card payment failed (payment recorded without it)', err);
    }
    await completeTerminalPayment(ctx, payment.orderId, checkout.paymentId, tipPence);
  } else if (checkout.status === 'cancelled') {
    await failTerminalPayment(ctx, payment.orderId, 'cancelled');
  }
}

/** How often the kiosk's status checks may ask the provider directly (the webhook normally gets there first). */
const CHECK_EVERY_MS = 4000;

/**
 * The kiosk asked how its card payment is going: if the provider's webhook hasn't settled it after a few seconds, ask
 * the provider directly (at most every few seconds per payment). Covers a slow or lost webhook on a weak connection,
 * and is how a provider without webhooks (D49, partial) gets its answer.
 */
export async function syncTerminalPayment(ctx: Ctx, orderId: string) {
  const [payment] = await ctx.db
    .select()
    .from(payments)
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')));
  if (!payment?.providerCheckoutId || simulated(payment)) return;
  const now = Date.now();
  if (now - payment.createdAt.getTime() < CHECK_EVERY_MS || (payment.checkedAt && now - payment.checkedAt.getTime() < CHECK_EVERY_MS)) return;
  await ctx.db.update(payments).set({ checkedAt: new Date(now) }).where(eq(payments.id, payment.id));
  const { provider, access } = await providerAccess(ctx, payment.brandId, providerOf(payment));
  await settleCheckout(ctx, payment, await need(provider, 'getCheckout')(access, payment.providerCheckoutId));
}

/** The customer tapped Cancel on the kiosk: cancel on the card machine. The provider's answer settles the order. */
export async function cancelTerminalPayment(ctx: Ctx, orderId: string) {
  const [payment] = await ctx.db
    .select()
    .from(payments)
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, 'card_terminal'), eq(payments.state, 'pending')));
  if (!payment?.providerCheckoutId) return;
  if (simulated(payment)) return failTerminalPayment(ctx, orderId, 'cancelled');
  const { provider, access } = await providerAccess(ctx, payment.brandId, providerOf(payment));
  if (!provider.capabilities.cardMachines?.cancel) return;
  try {
    await settleCheckout(ctx, payment, await need(provider, 'cancelCheckout')(access, payment.providerCheckoutId));
  } catch (e) {
    // Too late to cancel (the customer is paying): the payment will settle as it lands.
    if (!(e instanceof ProviderError)) throw e;
  }
}

/** Webhook about a checkout (platform route): the payment it's about, wherever it belongs. */
export async function paymentByCheckout(db: Ctx['db'], provider: ProviderId, checkoutId: string): Promise<Payment | null> {
  return (await db.query.payments.findFirst({ where: and(eq(payments.provider, provider), eq(payments.providerCheckoutId, checkoutId)) })) ?? null;
}

/** Customer chose cash: the order goes to the kitchen now, pinned on the KDS until staff collect the money. */
export async function payByCash(ctx: Ctx, order: Order, opts: { print?: boolean } = {}): Promise<Order> {
  await ctx.db.insert(payments).values({ tenantId: ctx.tenantId, brandId: order.brandId, orderId: order.id, tender: 'cash', amountPence: order.totalPence, deviceId: order.deviceId });
  return placeOrder(ctx, order.id, 'awaiting_cash', opts);
}

/**
 * Pay at the window (#1): straight to the kitchen, pinned as due. No payment is recorded yet: the customer may pay by
 * card or cash, and staff record which when they take it (`collectPayment`).
 */
export async function payAtWindow(ctx: Ctx, order: Order): Promise<Order> {
  return placeOrder(ctx, order.id, 'awaiting_payment');
}

/** How a customer paid at the window, as staff record it. */
export interface WindowPayment {
  tender: 'cash' | 'card_elsewhere';
  /** For a card: the last digits or the app's receipt number, if staff note one. */
  reference?: string;
}

/**
 * KDS "Cash", "Card", "Cash taken" or "Card paid": the money due at the window was taken (cash in the till, a card on
 * a phone or another machine, or a card on a standalone card machine). The order joins the normal queue.
 */
export async function collectPayment(ctx: Ctx, orderId: string, how?: WindowPayment) {
  const order = await getOrder(ctx, orderId);
  if (!order) throw notFound('Order');
  if (order.paymentState === 'awaiting_payment') {
    if (!how) throw new AppError('Choose how it was paid: card or cash.');
    const card = how.tender === 'card_elsewhere';
    const now = new Date();
    // The state check makes a second tap (two staff at once) do nothing rather than record the money twice.
    const [placed] = await ctx.db
      .update(orders)
      .set({ paymentState: 'paid' })
      .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId), eq(orders.paymentState, 'awaiting_payment')))
      .returning({ id: orders.id });
    if (!placed) throw new AppError('Nothing is due on that order.', 'conflict');
    await ctx.db.batch([
      ctx.db.insert(payments).values({
        tenantId: ctx.tenantId,
        brandId: order.brandId,
        orderId,
        tender: how.tender,
        amountPence: order.totalPence,
        state: 'completed',
        deviceId: order.deviceId,
        collectedBy: ctx.user?.id ?? null,
        reference: how.reference?.trim() || null,
        completedAt: now,
      }),
      ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, card ? 'card_paid' : 'cash_collected', { amountPence: order.totalPence, atWindow: true })),
    ]);
    await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId });
    return;
  }
  const card = order.paymentState === 'awaiting_card';
  if (!card && order.paymentState !== 'awaiting_cash') throw new AppError('Nothing is due on that order.', 'conflict');
  const [payment] = await ctx.db
    .update(payments)
    .set({ state: 'completed', collectedBy: ctx.user?.id ?? null, completedAt: new Date() })
    .where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.tender, card ? 'card_terminal' : 'cash'), eq(payments.state, 'pending')))
    .returning();
  if (!payment) throw new AppError('Nothing is due on that order.', 'conflict');
  await ctx.db.batch([
    ctx.db.update(orders).set({ paymentState: 'paid' }).where(and(eq(orders.id, orderId), eq(orders.paymentState, order.paymentState))),
    ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, card ? 'card_paid' : 'cash_collected', { amountPence: payment.amountPence })),
  ]);
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId });
}

export async function listPayments(ctx: Ctx, orderId: string): Promise<Payment[]> {
  return ctx.db.select().from(payments).where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId)));
}

/** Refunds worked out and, for card payments, already accepted by the provider: saved once the adjustment exists. */
export interface PreparedRefunds {
  /** Payments still due at the window (cash, or a standalone card machine): cancelled, nothing to hand back. */
  cancelDue: string[];
  /** Some card money goes back by hand (a standalone card machine, or a card taken elsewhere): staff are told to. */
  onMachine: boolean;
  rows: { id: string; paymentId: string; amountPence: number; state: 'pending' | 'completed'; providerRefundId: string | null }[];
}

/**
 * Give `amountPence` back across the order's completed payments (card first, then cash); money still due at the
 * window is cancelled instead. Card refunds go to the provider **first**, so if it refuses nothing is recorded and
 * staff see its reason (D38). Pending refunds complete by the provider's webhook (or Hatch asking). A provider whose
 * refunds are by hand (a standalone card machine) is recorded as refunded: staff refund it on the machine, and the
 * screens say so. Otherwise only the simulator's own payments are refunded without a provider.
 */
export async function prepareRefunds(ctx: Ctx, orderId: string, amountPence: number, reason: string): Promise<PreparedRefunds> {
  const pays = await listPayments(ctx, orderId);
  const prepared: PreparedRefunds = { cancelDue: pays.filter(dueAtWindow).map((p) => p.id), onMachine: false, rows: [] };
  const refunded = await refundsFor(ctx, pays.map((p) => p.id));
  let left = amountPence;
  const done = pays.filter((p) => p.state === 'completed').sort((a, b) => (a.tender === 'cash' ? 1 : 0) - (b.tender === 'cash' ? 1 : 0));
  for (const p of done) {
    if (left <= 0) break;
    const already = refunded.filter((r) => r.paymentId === p.id && r.state !== 'failed').reduce((s, r) => s + r.amountPence, 0);
    const take = Math.min(left, p.amountPence - already);
    if (take <= 0) continue;
    const id = crypto.randomUUID();
    // By hand: a card taken at the window on a phone or another machine, or a provider whose refunds are by hand.
    const byHand = p.tender === 'card_elsewhere' || (p.tender !== 'cash' && !simulated(p) && paymentProvider(providerOf(p))?.capabilities.refunds === 'manual');
    if (p.tender === 'cash' || simulated(p) || byHand) {
      prepared.rows.push({ id, paymentId: p.id, amountPence: take, state: 'completed', providerRefundId: null });
      if (byHand) prepared.onMachine = true;
    } else if (p.providerPaymentId) {
      const { provider, access } = await providerAccess(ctx, p.brandId, providerOf(p));
      let r: RefundResult;
      try {
        // The refund row's id as the idempotency key: retrying never refunds twice.
        r = await need(provider, 'refund')(access, { idempotencyKey: id, paymentId: p.providerPaymentId, amountPence: take, reason });
      } catch (e) {
        throw new AppError(e instanceof ProviderError ? `${provider.name} didn't refund it: ${e.message}` : `Couldn't reach ${provider.name}, so nothing was refunded. Please try again.`, 'conflict');
      }
      if (r.status === 'failed') throw new AppError(`${provider.name} ${r.rejected ? 'rejected' : "couldn't complete"} the refund, so nothing was refunded.`, 'conflict');
      prepared.rows.push({ id, paymentId: p.id, amountPence: take, state: r.status, providerRefundId: r.id });
    } else {
      throw new AppError('This card payment has no record at the card provider, so Hatch can’t refund it. Refund it there.', 'conflict');
    }
    left -= take;
  }
  return prepared;
}

/** Save prepared refunds against their adjustment. */
export async function saveRefunds(ctx: Ctx, prepared: PreparedRefunds, adjustmentId: string) {
  for (const id of prepared.cancelDue) await ctx.db.update(payments).set({ state: 'cancelled' }).where(eq(payments.id, id));
  if (prepared.rows.length) await ctx.db.insert(refunds).values(prepared.rows.map((r) => ({ ...r, tenantId: ctx.tenantId, adjustmentId })));
}

/** Webhook (platform route) or a direct check: a provider's refund completed or failed. */
export async function refundUpdated(db: Ctx['db'], refund: RefundResult): Promise<{ tenantId: string; brandId: string } | null> {
  if (refund.status === 'pending') return null;
  const [row] = await db.update(refunds).set({ state: refund.status }).where(eq(refunds.providerRefundId, refund.id)).returning();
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
 * Backup for the provider's refund webhook (D38): ask about card refunds still pending after a few seconds. Run when
 * the KDS's Recent orders loads (for its orders) and by the cron (for everything).
 */
export async function syncPendingRefunds(ctx: Ctx, orderIds?: string[]): Promise<number> {
  const conditions = [eq(refunds.tenantId, ctx.tenantId), eq(refunds.state, 'pending'), lt(refunds.createdAt, new Date(Date.now() - 5000))];
  const rows = await ctx.db.select({ refund: refunds, payment: payments }).from(refunds).innerJoin(payments, eq(payments.id, refunds.paymentId)).where(and(...conditions));
  let changed = 0;
  for (const { refund, payment } of rows) {
    if (!refund.providerRefundId || (orderIds && !orderIds.includes(payment.orderId))) continue;
    try {
      const { provider, access } = await providerAccess(ctx, payment.brandId, providerOf(payment));
      const r = await need(provider, 'getRefund')(access, refund.providerRefundId);
      if (await refundUpdated(ctx.db, r)) changed++;
      else log.info(`${provider.id}: refund still waiting`, { status: r.status, refundId: refund.id });
    } catch (err) {
      await reportProblem(ctx.db, ctx.tenantId, 'payments', 'Checking a refund with the card provider failed', err);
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

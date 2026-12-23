import { and, asc, eq, isNull, lt, or } from 'drizzle-orm';
import { adjustments, orderEvents, orders, orderStatuses, reasons, refunds, type AdjustmentKind, type ReasonKind } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { releaseSlots } from '~/modules/slots/service';
import { restockOrder } from '~/modules/inventory/service';
import { notifyTruck } from '~/modules/live/notify';
import { log } from '~/server/log';
import { carryOutRefunds, planRefunds, refundableAmount } from '~/modules/payments/service';
import { getSettings } from '~/modules/settings/service';
import { slotSettings } from '~/modules/settings/groups';
import { cancelBy } from './phone-rules';
import { eventValues, getOrder, listStatuses, placeOrder, PLACED_STATES, type Order } from './service';

export type Reason = typeof reasons.$inferSelect;

export async function listReasons(ctx: Ctx, kind?: ReasonKind): Promise<Reason[]> {
  const where = kind
    ? and(eq(reasons.tenantId, ctx.tenantId), eq(reasons.kind, kind), eq(reasons.active, true))
    : and(eq(reasons.tenantId, ctx.tenantId), eq(reasons.active, true));
  return ctx.db.select().from(reasons).where(where).orderBy(asc(reasons.kind), asc(reasons.sort));
}

async function reasonFor(ctx: Ctx, kind: ReasonKind, reasonId: string): Promise<Reason> {
  const reason = await ctx.db.query.reasons.findFirst({ where: and(eq(reasons.tenantId, ctx.tenantId), eq(reasons.id, reasonId), eq(reasons.kind, kind)) });
  if (!reason) throw new AppError('Choose a reason.');
  return reason;
}

async function closedStatusId(ctx: Ctx): Promise<string | null> {
  const s = await ctx.db.query.orderStatuses.findFirst({ where: and(eq(orderStatuses.tenantId, ctx.tenantId), eq(orderStatuses.closed, true)), orderBy: asc(orderStatuses.sort) });
  return s?.id ?? null;
}

interface AdjustmentInput {
  orderId: string;
  reasonId: string;
  note?: string;
  restock?: boolean;
}

/** The adjustment's row, before any money moves (#49, A7): the refunds hang off it. */
async function recordAdjustment(ctx: Ctx, order: Order, kind: AdjustmentKind, reason: Reason, amountPence: number, input: AdjustmentInput, restock: boolean) {
  const adjustmentId = crypto.randomUUID();
  await ctx.db.insert(adjustments).values({
    id: adjustmentId,
    tenantId: ctx.tenantId,
    orderId: order.id,
    kind,
    amountPence,
    reasonId: reason.id,
    reasonLabel: reason.label,
    note: input.note ?? '',
    restock,
    userId: ctx.user?.id ?? null,
    at: new Date(),
  });
  return adjustmentId;
}

/** A claim lasts this long at most: a request that died mid-way doesn't lock the order for good. */
const CLAIM_MS = 60_000;

/**
 * One void, refund or comp at a time per order (#49, A7): the KDS and the admin acting together, or a double tap,
 * can't both give money back. The order must still be as it was read. Returns the release.
 */
async function claim(ctx: Ctx, order: Order): Promise<() => Promise<void>> {
  const now = Date.now();
  const [got] = await ctx.db
    .update(orders)
    .set({ adjustingAt: new Date(now) })
    .where(
      and(
        eq(orders.tenantId, ctx.tenantId),
        eq(orders.id, order.id),
        eq(orders.paymentState, order.paymentState),
        or(isNull(orders.adjustingAt), lt(orders.adjustingAt, new Date(now - CLAIM_MS))),
      ),
    )
    .returning({ id: orders.id });
  if (!got) throw new AppError('Someone else is changing this order right now. Check it again in a moment.', 'conflict');
  return async () => {
    await ctx.db.update(orders).set({ adjustingAt: null }).where(eq(orders.id, order.id));
  };
}

interface GiveBack {
  kind: AdjustmentKind;
  reason: Reason;
  input: AdjustmentInput;
  /** What the adjustment says (a void or comp names the order's total). */
  recordPence: number;
  /** Money taken that goes back (0 when the money was still due: that's cancelled instead). */
  backPence: number;
  restock: boolean;
  state: Order['paymentState'];
  restockKind: 'void_restock' | 'refund_restock';
  close: boolean;
}

/**
 * Void, refund or comp: claim the order, record the adjustment and its refunds, then ask the providers (#49, A7,
 * amending D38). If a provider refuses and nothing went back, nothing is counted: the records are removed and staff
 * see the reason. If part went back (an order paid two ways), that part is kept and staff are told about the rest.
 */
async function giveBack(ctx: Ctx, order: Order, g: GiveBack) {
  const release = await claim(ctx, order);
  try {
    const plan = await planRefunds(ctx, order.id, g.backPence);
    const planned = plan.rows.reduce((n, r) => n + r.amountPence, 0);
    if (planned < g.backPence) throw new AppError(`You can refund up to £${(planned / 100).toFixed(2)}.`);
    const adjustmentId = await recordAdjustment(ctx, order, g.kind, g.reason, g.recordPence, g.input, g.restock);
    const { backPence, refusal } = await carryOutRefunds(ctx, plan, adjustmentId, g.reason.label);
    const kindEvent = g.kind === 'void' ? 'voided' : g.kind === 'refund' ? 'refunded' : 'comped';
    if (refusal && backPence === 0 && !plan.cancelDue.length) {
      log.warn('A refund was refused; nothing recorded', { orderId: order.id, refusal });
      await ctx.db.delete(refunds).where(eq(refunds.adjustmentId, adjustmentId));
      await ctx.db.delete(adjustments).where(eq(adjustments.id, adjustmentId));
      throw new AppError(refusal, 'conflict');
    }
    if (refusal) {
      await ctx.db.update(adjustments).set({ amountPence: backPence }).where(eq(adjustments.id, adjustmentId));
      await ctx.db.insert(orderEvents).values(eventValues(ctx, order.id, kindEvent, { amountPence: backPence, reason: g.reason.label }));
      await finish(ctx, order, 'part_refunded', g.restock, g.restockKind, false);
      throw new AppError(`£${(backPence / 100).toFixed(2)} went back, but not the rest. ${refusal}`, 'conflict');
    }
    await ctx.db.insert(orderEvents).values(eventValues(ctx, order.id, kindEvent, { amountPence: g.recordPence, reason: g.reason.label }));
    await finish(ctx, order, g.state, g.restock, g.restockKind, g.close);
    return { onMachine: plan.onMachine };
  } finally {
    await release();
  }
}

async function finish(ctx: Ctx, order: Order, paymentState: Order['paymentState'], restock: boolean, restockKind: 'void_restock' | 'refund_restock', close: boolean) {
  const statusId = close ? await closedStatusId(ctx) : order.statusId;
  await ctx.db.update(orders).set({ paymentState, statusId, statusChangedAt: close ? new Date() : order.statusChangedAt }).where(eq(orders.id, order.id));
  if (restock) await restockOrder(ctx, order.brandId, order.id, restockKind);
  // Cancelled: someone else can have its collection time (#58).
  if (paymentState === 'voided') await releaseSlots(ctx, order.id);
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId: order.id });
}

async function placedOrder(ctx: Ctx, orderId: string): Promise<Order> {
  const order = await getOrder(ctx, orderId);
  if (!order) throw notFound('Order');
  // Say what to do instead of a dead end (D38).
  if (order.paymentState === 'refunded') throw new AppError('Already refunded in full. Use “Remove from kitchen” to take it off the screen.', 'conflict');
  if (order.paymentState === 'payment_cancelled') throw new AppError('Its payment was already cancelled. Use “Remove from kitchen” to take it off the screen.', 'conflict');
  if (order.paymentState === 'voided') throw new AppError('That order was already cancelled.', 'conflict');
  if (!PLACED_STATES.includes(order.paymentState)) throw new AppError('That order can’t be changed any more.', 'conflict');
  return order;
}

/**
 * Void: cancelled before it's made (accidental order, cash never paid). Any money taken goes back, money still due
 * at the window is cancelled, stock is put back by default, and the order leaves the KDS.
 */
export async function voidOrder(ctx: Ctx, input: AdjustmentInput) {
  const order = await placedOrder(ctx, input.orderId);
  const reason = await reasonFor(ctx, 'void', input.reasonId);
  const restock = input.restock ?? true;
  return giveBack(ctx, order, { kind: 'void', reason, input, recordPence: order.totalPence, backPence: await refundableAmount(ctx, order.id), restock, state: 'voided', restockKind: 'void_restock', close: true });
}

/**
 * Refund: money back after it was made. Whole order unless an amount is given; stock not put back by default.
 * On an order whose money is still due at the window (cash, or a standalone card machine), what's due is cancelled
 * instead: nothing to hand back.
 */
export async function refundOrder(ctx: Ctx, input: AdjustmentInput & { amountPence?: number }) {
  const order = await placedOrder(ctx, input.orderId);
  if (order.paymentState === 'comped') throw new AppError('That order was given free, so there is nothing to refund.', 'conflict');
  const reason = await reasonFor(ctx, 'refund', input.reasonId);
  const due = order.paymentState === 'awaiting_cash' || order.paymentState === 'awaiting_card' || order.paymentState === 'awaiting_payment';
  const refundable = due ? order.totalPence : await refundableAmount(ctx, order.id);
  const amount = input.amountPence ?? refundable;
  if (amount <= 0 || amount > refundable) throw new AppError(`You can refund up to £${(refundable / 100).toFixed(2)}.`);
  // Money not yet taken can only be cancelled in full: a part of it isn't a refund of anything (#49, A7).
  if (due && amount !== refundable) throw new AppError('This order hasn’t been paid yet, so it can only be cancelled in full.');
  const restock = input.restock ?? false;
  // A standalone card machine's payment: recorded here, but the money goes back on the machine (`onMachine`).
  return giveBack(ctx, order, {
    kind: 'refund',
    reason,
    input,
    recordPence: amount,
    backPence: due ? 0 : amount,
    restock,
    // What was due and cancelled isn't a refund of anything: its own state, never a sale (#49, A5).
    state: due ? 'payment_cancelled' : amount === refundable ? 'refunded' : 'part_refunded',
    restockKind: 'refund_restock',
    close: false,
  });
}

/** Comp after payment (e.g. complimentary): money back, reported as comp value, stock stays used. */
export async function compOrder(ctx: Ctx, input: AdjustmentInput) {
  const order = await placedOrder(ctx, input.orderId);
  const reason = await reasonFor(ctx, 'comp', input.reasonId);
  return giveBack(ctx, order, { kind: 'comp', reason, input, recordPence: order.totalPence, backPence: await refundableAmount(ctx, order.id), restock: false, state: 'comped', restockKind: 'refund_restock', close: false });
}

/**
 * The customer cancels their own phone order (#58, D85): only before the kitchen starts it and before the owner's
 * cut-off, and only while nothing has been paid. One update decides, so staff starting it at the same moment wins.
 */
export async function cancelPhoneOrder(ctx: Ctx, orderId: string, now = Date.now()): Promise<void> {
  const order = await getOrder(ctx, orderId);
  if (!order || order.channel !== 'qr') throw notFound('Order');
  if (order.paymentState === 'voided') return;
  const tooLate = new AppError('It’s too late to cancel here. Please ask at the hatch.', 'conflict');
  const [settings, statuses] = await Promise.all([getSettings(ctx, slotSettings), listStatuses(ctx)]);
  const until = cancelBy(order, settings.cancelUntil);
  const first = statuses.find((s) => !s.closed);
  if (until === null || now >= until || !first) throw tooLate;
  const [gone] = await ctx.db
    .update(orders)
    .set({ paymentState: 'voided', statusId: await closedStatusId(ctx), statusChangedAt: new Date(now) })
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId), eq(orders.paymentState, 'awaiting_payment'), eq(orders.statusId, first.id), isNull(orders.adjustingAt)))
    .returning({ id: orders.id });
  if (!gone) throw tooLate;
  await ctx.db.insert(orderEvents).values(eventValues(ctx, order.id, 'voided', { amountPence: order.totalPence, reason: 'Cancelled by the customer' }));
  await releaseSlots(ctx, order.id);
  await restockOrder(ctx, order.brandId, order.id, 'void_restock');
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId: order.id });
}

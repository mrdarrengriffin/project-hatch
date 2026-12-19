import { and, asc, eq } from 'drizzle-orm';
import { adjustments, orderEvents, orders, orderStatuses, reasons, type AdjustmentKind, type ReasonKind } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { restockOrder } from '~/modules/inventory/service';
import { notifyTruck } from '~/modules/live/notify';
import { prepareRefunds, refundableAmount, saveRefunds } from '~/modules/payments/service';
import { eventValues, getOrder, placeOrder, PLACED_STATES, type Order } from './service';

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

async function record(ctx: Ctx, order: Order, kind: AdjustmentKind, reason: Reason, amountPence: number, input: AdjustmentInput, restock: boolean) {
  const adjustmentId = crypto.randomUUID();
  await ctx.db.batch([
    ctx.db.insert(adjustments).values({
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
    }),
    ctx.db.insert(orderEvents).values(eventValues(ctx, order.id, kind === 'void' ? 'voided' : kind === 'refund' ? 'refunded' : 'comped', { amountPence, reason: reason.label })),
  ]);
  return adjustmentId;
}

async function finish(ctx: Ctx, order: Order, paymentState: Order['paymentState'], restock: boolean, restockKind: 'void_restock' | 'refund_restock', close: boolean) {
  const statusId = close ? await closedStatusId(ctx) : order.statusId;
  await ctx.db.update(orders).set({ paymentState, statusId, statusChangedAt: close ? new Date() : order.statusChangedAt }).where(eq(orders.id, order.id));
  if (restock) await restockOrder(ctx, order.brandId, order.id, restockKind);
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId: order.id });
}

async function placedOrder(ctx: Ctx, orderId: string): Promise<Order> {
  const order = await getOrder(ctx, orderId);
  if (!order) throw notFound('Order');
  // Say what to do instead of a dead end (D38).
  if (order.paymentState === 'refunded') throw new AppError('Already refunded in full. Use “Remove from kitchen” to take it off the screen.', 'conflict');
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
  // Money back first (if the provider refuses, nothing is recorded), then the record.
  const prepared = await prepareRefunds(ctx, order.id, await refundableAmount(ctx, order.id), reason.label);
  await saveRefunds(ctx, prepared, await record(ctx, order, 'void', reason, order.totalPence, input, restock));
  await finish(ctx, order, 'voided', restock, 'void_restock', true);
  return { onMachine: prepared.onMachine };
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
  const restock = input.restock ?? false;
  // Money still due is just cancelled; only money actually taken goes back, card refunds through the provider first.
  const prepared = await prepareRefunds(ctx, order.id, due ? 0 : amount, reason.label);
  await saveRefunds(ctx, prepared, await record(ctx, order, 'refund', reason, amount, input, restock));
  await finish(ctx, order, amount === refundable ? 'refunded' : 'part_refunded', restock, 'refund_restock', false);
  // A standalone card machine's payment: recorded here, but the money goes back on the machine.
  return { onMachine: prepared.onMachine };
}

/** Comp after payment (e.g. complimentary): money back, reported as comp value, stock stays used. */
export async function compOrder(ctx: Ctx, input: AdjustmentInput) {
  const order = await placedOrder(ctx, input.orderId);
  const reason = await reasonFor(ctx, 'comp', input.reasonId);
  const prepared = await prepareRefunds(ctx, order.id, await refundableAmount(ctx, order.id), reason.label);
  await saveRefunds(ctx, prepared, await record(ctx, order, 'comp', reason, order.totalPence, input, false));
  await finish(ctx, order, 'comped', false, 'refund_restock', false);
  return { onMachine: prepared.onMachine };
}


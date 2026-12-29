import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { inChunks, insertParts } from '~/server/chunks';
import type { BatchItem } from 'drizzle-orm/batch';
import {
  adjustments,
  orderCounters,
  orderEvents,
  orderLineModifiers,
  orderLines,
  orders,
  orderStatuses,
  payments,
  refunds,
  slotBookings,
  tradingSessions,
  type Channel,
  type OrderEventKind,
  type PaymentState,
} from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { businessToday, dayStartsAt } from '~/modules/settings/service';
import { businessDate } from '~/server/time';
import { countWalkUp } from '~/modules/slots/walk-up';
import type { PricedBasket } from '~/modules/catalogue/pricing/types';
import { takeOrderStock } from '~/modules/inventory/service';
import { waitUntil } from 'cloudflare:workers';
import { tellReady } from '~/modules/alerts/service';
import { notifyTruck } from '~/modules/live/notify';
import { printNewOrder } from '~/modules/printing/service';
import { isUpcoming } from '~/modules/slots/plan';
import { inTestMode } from '~/modules/payments/connections';
import { refundFlag, type RefundFlag } from '~/modules/payments/flags';
import type { TradingSession } from '~/modules/sessions/service';

export const MAX_ORDER_NUMBER = 999;
/** Orders still awaiting card payment after this long are expired by the cron job. */
export const OPEN_TTL_MS = 15 * 60 * 1000;

export type Order = typeof orders.$inferSelect;
export type OrderLine = typeof orderLines.$inferSelect;
export type OrderStatus = typeof orderStatuses.$inferSelect;
type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];

/** States in which an order is in (or has been through) the kitchen. */
export const PLACED_STATES: readonly PaymentState[] = ['awaiting_cash', 'awaiting_card', 'awaiting_payment', 'paid', 'part_refunded', 'comped'];
/** In the kitchen with the money still to take at the window: pay at the window (#1), cash, or a standalone card machine (D49). */
/** In (or through) the kitchen, including those whose money is all back or was never taken. */
export const KITCHEN_STATES: readonly PaymentState[] = [...PLACED_STATES, 'refunded', 'payment_cancelled'];
/** In the kitchen, but no money left to give back or take: refunded in full, or what was due cancelled. */
export const SETTLED_STATES: readonly PaymentState[] = ['refunded', 'payment_cancelled'];
export const DUE_STATES: readonly PaymentState[] = ['awaiting_cash', 'awaiting_card', 'awaiting_payment'];

export function eventValues(ctx: Ctx, orderId: string, kind: OrderEventKind, data?: Record<string, unknown>, deviceId?: string | null) {
  return { tenantId: ctx.tenantId, orderId, kind, data: data ?? null, userId: ctx.user?.id ?? null, deviceId: deviceId ?? null, at: new Date() };
}

export interface NewOrder {
  brandId: string;
  /** None for an order with a collection time made before staff opened: it joins the session when they do. */
  session: TradingSession | null;
  /** Where it's collected, when there's no session to say. */
  locationId?: string;
  /** The collection time chosen, and when it joins the kitchen's queue (#58). */
  collectAt?: Date | null;
  queueAt?: Date | null;
  channel: Channel;
  deviceId?: string | null;
  customerName?: string;
  /** Asked for only on an order for a later day (#58). */
  customerPhone?: string;
  basket: PricedBasket;
  /** The kiosk's or phone's key for this checkout (#47, A8). */
  checkoutKey?: string | null;
}

/** Save a priced basket as an `open` order with its lines, ready for payment. */
export async function createOrder(ctx: Ctx, input: NewOrder): Promise<Order> {
  const { basket } = input;
  const orderId = crypto.randomUUID();
  const writes: BatchItem<'sqlite'>[] = [
    ctx.db.insert(orders).values({
      id: orderId,
      tenantId: ctx.tenantId,
      brandId: input.brandId,
      locationId: input.session?.locationId ?? input.locationId ?? null,
      sessionId: input.session?.id ?? null,
      collectAt: input.collectAt ?? null,
      queueAt: input.queueAt ?? null,
      channel: input.channel,
      deviceId: input.deviceId ?? null,
      customerName: input.customerName ?? '',
      customerPhone: input.customerPhone ?? '',
      subtotalPence: basket.subtotalPence,
      taxPence: basket.taxPence,
      totalPence: basket.totalPence,
      costPence: basket.costPence,
      stockUsed: basket.stockUsed,
      test: await inTestMode(ctx),
      checkoutKey: input.checkoutKey ?? null,
    }),
  ];
  basket.lines.forEach((line, i) => {
    const lineId = crypto.randomUUID();
    const { modifiers, ...fields } = line;
    writes.push(ctx.db.insert(orderLines).values({ id: lineId, tenantId: ctx.tenantId, orderId, sort: i, ...fields }));
    // In parts: a line with many extras would pass D1's limit of values in one statement (#48, A2).
    for (const part of insertParts(modifiers.map((m, j) => ({ tenantId: ctx.tenantId, lineId, sort: j, ...m })))) {
      writes.push(ctx.db.insert(orderLineModifiers).values(part));
    }
  });
  writes.push(ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, 'created', { channel: input.channel }, input.deviceId)));
  await ctx.db.batch(writes as Batch);
  return (await getOrder(ctx, orderId))!;
}

/** The order a checkout key already made, if any (#47, A8). */
export async function orderByCheckoutKey(ctx: Ctx, key: string): Promise<Order | null> {
  return (await ctx.db.query.orders.findFirst({ where: and(eq(orders.tenantId, ctx.tenantId), eq(orders.checkoutKey, key)) })) ?? null;
}

/** The database refused a second order with the same checkout key: the same checkout arrived twice at once. */
export const isRepeatCheckout = (e: unknown) => /UNIQUE constraint failed: [^\n]*checkout_key/.test(String((e as { cause?: unknown })?.cause ?? e));

export async function getOrder(ctx: Ctx, orderId: string): Promise<Order | null> {
  return (await ctx.db.query.orders.findFirst({ where: and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId)) })) ?? null;
}

export async function listStatuses(ctx: Ctx): Promise<OrderStatus[]> {
  return ctx.db.select().from(orderStatuses).where(eq(orderStatuses.tenantId, ctx.tenantId)).orderBy(asc(orderStatuses.sort));
}

/**
 * Send an `open` order to the kitchen as paid (card), awaiting cash or card at the window, or comped: number it, give it the first
 * status, take its stock, tell the KDS. Idempotent: only the first call for an open order does anything, so a
 * repeated webhook is harmless. Returns the order either way.
 *
 * The claim, its number and its status are one batch (one transaction in D1), so a failure part-way can't leave an
 * order taken but unnumbered (#49, A6). A card payment that completes late may also place an order the cron expired
 * while the customer waited: the money was taken, so the food is owed.
 */
export async function placeOrder(ctx: Ctx, orderId: string, state: 'paid' | 'awaiting_cash' | 'awaiting_card' | 'awaiting_payment' | 'comped', opts: { print?: boolean } = {}): Promise<Order> {
  const current = await getOrder(ctx, orderId);
  if (!current) throw notFound('Order');
  const claimable: PaymentState[] = state === 'paid' ? ['open', 'expired'] : ['open'];
  if (!claimable.includes(current.paymentState)) return current;
  // The order's trading session owns the business day and its run of numbers (#50, A4): an order at 00:30 in a shift
  // that opened at 6pm is that day's next number, not 1.
  const session = current.sessionId ? await ctx.db.query.tradingSessions.findFirst({ where: and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.id, current.sessionId)) }) : null;
  const date = session?.businessDate ?? (current.collectAt ? businessDate(current.collectAt, await dayStartsAt(ctx)) : await businessToday(ctx));
  const first = (await listStatuses(ctx)).find((s) => !s.closed);
  const claimableNow = and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId), inArray(orders.paymentState, claimable));
  const now = new Date();
  const [, claimed] = await ctx.db.batch([
    // The next number for the brand's day, taken only if the order can still be claimed: a repeat skips no number.
    ctx.db
      .insert(orderCounters)
      .select(
        ctx.db
          .select({ tenantId: sql<string>`${ctx.tenantId}`.as('tenant_id'), brandId: sql<string>`${current.brandId}`.as('brand_id'), businessDate: sql<string>`${date}`.as('business_date'), last: sql<number>`1`.as('last') })
          .from(orders)
          .where(claimableNow),
      )
      .onConflictDoUpdate({
        target: [orderCounters.brandId, orderCounters.businessDate],
        set: { last: sql`CASE WHEN ${orderCounters.last} >= ${MAX_ORDER_NUMBER} THEN 1 ELSE ${orderCounters.last} + 1 END` },
      }),
    ctx.db
      .update(orders)
      .set({
        paymentState: state,
        placedAt: now,
        number: sql`(SELECT ${orderCounters.last} FROM ${orderCounters} WHERE ${orderCounters.brandId} = ${current.brandId} AND ${orderCounters.businessDate} = ${date})`,
        businessDate: date,
        statusId: first?.id ?? null,
        statusChangedAt: now,
      })
      .where(claimableNow)
      .returning(),
  ]);
  const order = claimed[0];
  // Another request placed it a moment ago.
  if (!order) return (await getOrder(ctx, orderId))!;
  await ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, 'placed', { as: state, number: order.number, ...(current.paymentState === 'expired' && { revived: true }) }));
  // Optional features that react to a placed order hook in here (D55). Each records its own failure.
  // One for a later day takes its stock when that day opens (`openSession`).
  if (date <= (await businessToday(ctx))) await takeOrderStock(ctx, order.brandId, orderId, order.stockUsed);
  if (opts.print !== false) await countWalkUp(ctx, order);
  // Dev sample orders skip the printer (a real one may be polling the dev server).
  // One booked for later prints when it joins the queue (`queueJoined`).
  if (opts.print !== false && !isUpcoming(order)) await printNewOrder(ctx, orderId, order.brandId);
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId });
  return order;
}

/** A card payment failed or was cancelled: the order never reaches the kitchen. */
export async function markOrderFailed(ctx: Ctx, orderId: string) {
  const res = await ctx.db
    .update(orders)
    .set({ paymentState: 'failed' })
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId), eq(orders.paymentState, 'open')))
    .returning({ id: orders.id });
  if (res.length) await ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, 'payment_failed'));
}

export interface TicketLine extends OrderLine {
  modifiers: (typeof orderLineModifiers.$inferSelect)[];
}
export interface Ticket {
  order: Order;
  status: OrderStatus | null;
  lines: TicketLine[];
}

async function linesFor(ctx: Ctx, orderIds: string[]) {
  if (!orderIds.length) return new Map<string, TicketLine[]>();
  // A busy KDS can show more orders than D1 takes values in one statement: in parts (#48, A2).
  const parts = await inChunks(orderIds, async (ids) => [
    await ctx.db.batch([
      ctx.db.select().from(orderLines).where(and(eq(orderLines.tenantId, ctx.tenantId), inArray(orderLines.orderId, ids))).orderBy(asc(orderLines.sort)),
      ctx.db
        .select({ m: orderLineModifiers })
        .from(orderLineModifiers)
        .innerJoin(orderLines, eq(orderLines.id, orderLineModifiers.lineId))
        .where(and(eq(orderLineModifiers.tenantId, ctx.tenantId), inArray(orderLines.orderId, ids)))
        .orderBy(asc(orderLineModifiers.sort)),
    ]),
  ]);
  const lines = parts.flatMap((p) => p[0]);
  const mods = parts.flatMap((p) => p[1]);
  const byOrder = new Map<string, TicketLine[]>();
  for (const l of lines) {
    const withMods = { ...l, modifiers: mods.filter((m) => m.m.lineId === l.id).map((m) => m.m) };
    byOrder.set(l.orderId, [...(byOrder.get(l.orderId) ?? []), withMods]);
  }
  return byOrder;
}

/**
 * What a brand's KDS shows: orders in the kitchen whose status isn't closed, plus closed ones for
 * `keepClosedSeconds` after closing. One booked for a later day isn't here until that day (`listLaterOrders`). Cash still to collect comes first, then alerting statuses, then oldest.
 */
export async function listKitchenOrders(ctx: Ctx, brandId: string, keepClosedSeconds: number): Promise<Ticket[]> {
  const now = new Date(), dayAgo = new Date(now.getTime() - 24 * 3600_000);
  const rows = await ctx.db
    .select({ order: orders, status: orderStatuses })
    .from(orders)
    .leftJoin(orderStatuses, eq(orders.statusId, orderStatuses.id))
    .where(
      and(
        eq(orders.tenantId, ctx.tenantId),
        eq(orders.brandId, brandId),
        inArray(orders.paymentState, KITCHEN_STATES),
        // Booked days ago for today counts from when it's collected.
        or(gte(orders.placedAt, dayAgo), gte(orders.collectAt, dayAgo)),
        or(isNull(orders.collectAt), lte(orders.businessDate, await businessToday(ctx, now)), lte(orders.queueAt, now)),
      ),
    )
    .orderBy(asc(orders.placedAt));
  const cutoff = Date.now() - keepClosedSeconds * 1000;
  const visible = rows.filter((r) => !r.status?.closed || (r.order.statusChangedAt?.getTime() ?? 0) >= cutoff);
  const rank = (r: (typeof rows)[number]) => (DUE_STATES.includes(r.order.paymentState) ? 0 : r.status?.alerting ? 1 : r.status?.closed ? 3 : 2);
  // A booked order takes its turn from when it joined the queue, not when it was booked.
  const joined = (r: (typeof rows)[number]) => Math.max(r.order.placedAt?.getTime() ?? 0, r.order.queueAt?.getTime() ?? 0);
  visible.sort((a, b) => rank(a) - rank(b) || joined(a) - joined(b));
  const lines = await linesFor(ctx, visible.map((r) => r.order.id));
  return visible.map((r) => ({ order: r.order, status: r.status, lines: lines.get(r.order.id) ?? [] }));
}

/** Orders booked for a later day (#58), soonest first: what staff see ahead, and none of today's. */
export async function listLaterOrders(ctx: Ctx, brandId: string, now = new Date()): Promise<Ticket[]> {
  const rows = await ctx.db
    .select({ order: orders, status: orderStatuses })
    .from(orders)
    .leftJoin(orderStatuses, eq(orders.statusId, orderStatuses.id))
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.brandId, brandId), inArray(orders.paymentState, PLACED_STATES), gt(orders.businessDate, await businessToday(ctx, now)), gt(orders.queueAt, now)))
    .orderBy(asc(orders.collectAt));
  const open = rows.filter((r) => !r.status?.closed);
  const lines = await linesFor(ctx, open.map((r) => r.order.id));
  return open.map((r) => ({ ...r, lines: lines.get(r.order.id) ?? [] }));
}

export async function getTicket(ctx: Ctx, orderId: string): Promise<Ticket | null> {
  const [row] = await ctx.db
    .select({ order: orders, status: orderStatuses })
    .from(orders)
    .leftJoin(orderStatuses, eq(orders.statusId, orderStatuses.id))
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId)));
  if (!row) return null;
  return { ...row, lines: (await linesFor(ctx, [orderId])).get(orderId) ?? [] };
}

async function changeStatus(ctx: Ctx, order: Order, statusId: string) {
  await ctx.db.batch([
    // Working on an order booked for later starts it.
    ctx.db.update(orders).set({ statusId, statusChangedAt: new Date(), ...(isUpcoming(order) && { queueAt: new Date() }) }).where(eq(orders.id, order.id)),
    ctx.db.insert(orderEvents).values(eventValues(ctx, order.id, 'status_changed', { from: order.statusId, to: statusId })),
  ]);
  if (order.channel === 'qr') waitUntil(tellReady(ctx, order.id, statusId));
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId: order.id });
}

async function kitchenOrder(ctx: Ctx, orderId: string): Promise<Order> {
  const order = await getOrder(ctx, orderId);
  if (!order) throw notFound('Order');
  if (!KITCHEN_STATES.includes(order.paymentState)) throw new AppError('That order is not in the kitchen.', 'conflict');
  return order;
}

/** "Remove from kitchen": the order's done here (e.g. refunded but kept, already handed over). Moves it to the first closed status. */
export async function removeFromKitchen(ctx: Ctx, orderId: string) {
  const order = await kitchenOrder(ctx, orderId);
  const closed = (await listStatuses(ctx)).find((s) => s.closed);
  if (!closed) throw new AppError('Add an order status that ends an order (e.g. Collected) in the admin first.', 'conflict');
  if (order.statusId !== closed.id) await changeStatus(ctx, order, closed.id);
  // Gone now, not after the KDS's usual linger for closed orders: that window counts from the status change.
  await ctx.db.update(orders).set({ statusChangedAt: new Date(0) }).where(eq(orders.id, order.id));
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId: order.id });
}

/** KDS tap: move to the next status by sort. */
export async function advanceStatus(ctx: Ctx, orderId: string): Promise<Order> {
  const order = await kitchenOrder(ctx, orderId);
  const statuses = await listStatuses(ctx);
  const next = statuses[statuses.findIndex((s) => s.id === order.statusId) + 1];
  if (next) await changeStatus(ctx, order, next.id);
  return (await getOrder(ctx, orderId))!;
}

/** KDS order menu: set any status. */
export async function setStatus(ctx: Ctx, orderId: string, statusId: string) {
  const order = await kitchenOrder(ctx, orderId);
  if (!(await listStatuses(ctx)).some((s) => s.id === statusId)) throw notFound('Order status');
  if (order.statusId !== statusId) await changeStatus(ctx, order, statusId);
}

/** KDS item tick, on and off. */
export async function toggleLineDone(ctx: Ctx, lineId: string) {
  const [line] = await ctx.db.select().from(orderLines).where(and(eq(orderLines.tenantId, ctx.tenantId), eq(orderLines.id, lineId)));
  if (!line) throw notFound('Line');
  const order = await kitchenOrder(ctx, line.orderId);
  const doneAt = line.doneAt ? null : new Date();
  await ctx.db.batch([
    ctx.db.update(orderLines).set({ doneAt }).where(eq(orderLines.id, lineId)),
    ctx.db.insert(orderEvents).values(eventValues(ctx, order.id, 'line_done', { lineId, done: !!doneAt })),
  ]);
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId: order.id });
}

/** Cron: orders nobody paid for. */
export async function expireStaleOpenOrders(db: Db, now = Date.now()): Promise<number> {
  const expired = await db
    .update(orders)
    .set({ paymentState: 'expired' })
    .where(and(eq(orders.paymentState, 'open'), lt(orders.createdAt, new Date(now - OPEN_TTL_MS))))
    .returning({ id: orders.id });
  // Any collection time they were holding is free again (#58).
  await inChunks(expired.map((o) => o.id), async (ids) => (await db.delete(slotBookings).where(inArray(slotBookings.orderId, ids)), []));
  return expired.length;
}

// ---------- Admin ----------

export interface OrderFilters {
  brandId?: string | null;
  date?: string | null;
  state?: PaymentState | null;
  /** Only those booked for later: not in the kitchen's queue yet (#58). */
  upcoming?: boolean;
  /** Soonest collection first, then those without a time; else newest first. */
  byCollection?: boolean;
}

export async function listOrders(ctx: Ctx, f: OrderFilters, limit = 200) {
  const where: SQL[] = [eq(orders.tenantId, ctx.tenantId)];
  if (f.brandId) where.push(eq(orders.brandId, f.brandId));
  if (f.date) where.push(eq(orders.businessDate, f.date));
  if (f.state) where.push(eq(orders.paymentState, f.state));
  else where.push(or(inArray(orders.paymentState, [...KITCHEN_STATES, 'voided']))!);
  if (f.upcoming) where.push(gt(orders.queueAt, new Date()), ne(orders.paymentState, 'voided'));
  return ctx.db
    .select({ order: orders, status: orderStatuses })
    .from(orders)
    .leftJoin(orderStatuses, eq(orders.statusId, orderStatuses.id))
    .where(and(...where))
    .orderBy(...(f.byCollection ? [sql`${orders.collectAt} IS NULL`, asc(orders.collectAt)] : []), desc(orders.createdAt))
    .limit(limit);
}

/** The most recent orders whose number starts with `digits` (admin search, #36), newest first. */
export async function findOrdersByNumber(ctx: Ctx, digits: number, limit = 5) {
  return ctx.db
    .select({ order: orders, status: orderStatuses })
    .from(orders)
    .leftJoin(orderStatuses, eq(orders.statusId, orderStatuses.id))
    .where(and(eq(orders.tenantId, ctx.tenantId), inArray(orders.paymentState, [...KITCHEN_STATES, 'voided']), sql`cast(${orders.number} as text) like ${`${digits}%`}`))
    .orderBy(sql`${orders.number} <> ${digits}`, desc(orders.createdAt))
    .limit(limit);
}

/** Everything about one order: lines, payments, adjustments and the audit trail. */
export async function getOrderDetail(ctx: Ctx, orderId: string) {
  const ticket = await getTicket(ctx, orderId);
  if (!ticket) return null;
  const [pays, adjs, events] = await ctx.db.batch([
    ctx.db.select().from(payments).where(and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId))).orderBy(asc(payments.createdAt)),
    ctx.db.select().from(adjustments).where(and(eq(adjustments.tenantId, ctx.tenantId), eq(adjustments.orderId, orderId))).orderBy(asc(adjustments.at)),
    ctx.db.select().from(orderEvents).where(and(eq(orderEvents.tenantId, ctx.tenantId), eq(orderEvents.orderId, orderId))).orderBy(asc(orderEvents.at), asc(orderEvents.id)),
  ]);
  const refundRows = pays.length ? await ctx.db.select().from(refunds).where(and(eq(refunds.tenantId, ctx.tenantId), inArray(refunds.paymentId, pays.map((p) => p.id)))).orderBy(asc(refunds.createdAt)) : [];
  return { ...ticket, payments: pays, refunds: refundRows, adjustments: adjs, events };
}

/** Of these orders, the ones with a card refund the provider hasn't completed yet (admin and KDS show "Refund pending"). */
export async function ordersWithPendingRefunds(ctx: Ctx, orderIds: string[]): Promise<Set<string>> {
  if (!orderIds.length) return new Set();
  const rows = await inChunks(orderIds, (ids) =>
    ctx.db
      .select({ orderId: payments.orderId })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .where(and(eq(refunds.tenantId, ctx.tenantId), inArray(refunds.state, ['pending', 'requested']), inArray(payments.orderId, ids))),
  );
  return new Set(rows.map((r) => r.orderId));
}

/** Of these orders, those whose card refund is pending or failed (the KDS ticket says so). */
export async function refundFlags(ctx: Ctx, orderIds: string[]): Promise<Map<string, RefundFlag>> {
  if (!orderIds.length) return new Map();
  const rows = await inChunks(orderIds, (ids) =>
    ctx.db
      .select({ orderId: payments.orderId, state: refunds.state, createdAt: refunds.createdAt })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .where(and(eq(refunds.tenantId, ctx.tenantId), inArray(payments.orderId, ids))),
  );
  const flags = new Map<string, RefundFlag>();
  for (const id of new Set(rows.map((r) => r.orderId))) {
    const flag = refundFlag(rows.filter((r) => r.orderId === id));
    if (flag) flags.set(id, flag);
  }
  return flags;
}

/** Card payments that failed recently (the KDS notifies staff: the customer may still be waiting). */
export async function listRecentFailedOrders(ctx: Ctx, brandId: string, sinceMs: number) {
  return ctx.db
    .select({ id: orders.id, totalPence: orders.totalPence, createdAt: orders.createdAt, channel: orders.channel })
    .from(orders)
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.brandId, brandId), eq(orders.paymentState, 'failed'), gte(orders.createdAt, new Date(sinceMs))))
    .orderBy(desc(orders.createdAt))
    .limit(10);
}

export interface RecentOrder {
  order: Order;
  status: OrderStatus | null;
  /** A card refund the provider hasn't confirmed yet. */
  refundPending: boolean;
  tender: string | null;
}

/** Every order placed in a trading session, newest first: the KDS's Recent orders (finished ones included). */
export async function listSessionOrders(ctx: Ctx, sessionId: string): Promise<RecentOrder[]> {
  const rows = await ctx.db
    .select({ order: orders, status: orderStatuses })
    .from(orders)
    .leftJoin(orderStatuses, eq(orders.statusId, orderStatuses.id))
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.sessionId, sessionId), isNotNull(orders.placedAt)))
    .orderBy(desc(orders.placedAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.order.id);
  // A full day's orders pass D1's limit of values in one statement: in parts (#48, A2).
  const pays = await inChunks(ids, (part) => ctx.db.select().from(payments).where(and(eq(payments.tenantId, ctx.tenantId), inArray(payments.orderId, part))));
  const pending = await inChunks(
    pays.map((p) => p.id),
    (part) => ctx.db.select({ paymentId: refunds.paymentId }).from(refunds).where(and(eq(refunds.tenantId, ctx.tenantId), inArray(refunds.paymentId, part), eq(refunds.state, 'pending'))),
  );
  const pendingPay = new Set(pending.map((p) => p.paymentId));
  return rows.map((r) => {
    const mine = pays.filter((p) => p.orderId === r.order.id);
    const taken = mine.find((p) => p.state === 'completed') ?? mine[0];
    return { ...r, refundPending: mine.some((p) => pendingPay.has(p.id)), tender: taken?.tender ?? null };
  });
}

/** Phone orders (#29) placed in this trading session that are still waiting to be paid at the window. */
export async function unpaidPhoneOrders(ctx: Ctx, sessionId: string): Promise<number> {
  const [row] = await ctx.db
    .select({ n: sql<number>`count(*)` })
    .from(orders)
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.sessionId, sessionId), eq(orders.channel, 'qr'), eq(orders.paymentState, 'awaiting_payment')));
  return Number(row?.n ?? 0);
}

/**
 * After creating a phone order (not yet placed), whether it's past the session's limit of unpaid phone orders, counting
 * in the order they arrived: the waiting ones, plus those still being placed that came first. Checked after the insert
 * so orders arriving together can't all pass a count taken before any of them existed (#47, B2). An order past the
 * limit is expired at once, never reaching the kitchen.
 */
export async function overPhoneLimit(ctx: Ctx, order: Order, limit: number): Promise<boolean> {
  const [row] = await ctx.db
    .select({ n: sql<number>`count(*)` })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, ctx.tenantId),
        eq(orders.sessionId, order.sessionId!),
        eq(orders.channel, 'qr'),
        // Arrival order is the table's rowid: ids are random, and created_at has sub-millisecond fractions.
        sql`(${orders.paymentState} = 'awaiting_payment' or (${orders.paymentState} = 'open' and ${orders}.rowid <= (select o2.rowid from ${orders} o2 where o2.id = ${order.id})))`,
      ),
    );
  if (Number(row?.n ?? 0) <= limit) return false;
  await ctx.db.update(orders).set({ paymentState: 'expired' }).where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, order.id), eq(orders.paymentState, 'open')));
  return true;
}

/** Orders by id (this business's only), e.g. the ones a phone remembers placing. */
export async function ordersByIds(ctx: Ctx, ids: string[]): Promise<Order[]> {
  if (!ids.length) return [];
  return ctx.db.query.orders.findMany({ where: and(eq(orders.tenantId, ctx.tenantId), inArray(orders.id, ids)) });
}

/** A phone order with a time still to come (#59), and how often staff moved it; null once it's cancelled, finished or past. */
export async function bookedForCustomer(ctx: Ctx, orderId: string, now = Date.now()): Promise<{ order: Order; moves: number } | null> {
  const ticket = await getTicket(ctx, orderId);
  const o = ticket?.order;
  if (!o?.collectAt || o.channel !== 'qr' || o.collectAt.getTime() <= now || ticket!.status?.closed || !PLACED_STATES.includes(o.paymentState)) return null;
  return { order: o, moves: await ctx.db.$count(orderEvents, and(eq(orderEvents.tenantId, ctx.tenantId), eq(orderEvents.orderId, orderId), eq(orderEvents.kind, 'moved'))) };
}

/** This phone's orders still on their way (its cookie remembers which), newest first, for the top of the menu (#59). */
export async function phonesOwnOrders(ctx: Ctx, ids: string[], now = Date.now()): Promise<{ order: Order; status: OrderStatus | null }[]> {
  if (!ids.length) return [];
  const [found, statuses] = await Promise.all([ordersByIds(ctx, ids), listStatuses(ctx)]);
  return found
    .map((order) => ({ order, status: statuses.find((s) => s.id === order.statusId) ?? null }))
    .filter(({ order: o, status }) => o.channel === 'qr' && PLACED_STATES.includes(o.paymentState) && !status?.closed && Math.max(o.placedAt?.getTime() ?? 0, o.collectAt?.getTime() ?? 0) > now - 6 * 3_600_000)
    .sort((a, b) => b.order.createdAt.getTime() - a.order.createdAt.getTime());
}

/** Phone orders for one collection time still to be paid: a stop on orders that use no space, such as drinks (#58). */
export async function unpaidForSlot(ctx: Ctx, brandId: string, collectAt: Date): Promise<number> {
  return ctx.db.$count(orders, and(eq(orders.tenantId, ctx.tenantId), eq(orders.brandId, brandId), eq(orders.collectAt, collectAt), eq(orders.channel, 'qr'), eq(orders.paymentState, 'awaiting_payment')));
}

/** An order that never got its collection time: gone before the kitchen saw it. */
export async function dropUnplaced(ctx: Ctx, orderId: string): Promise<void> {
  await ctx.db.update(orders).set({ paymentState: 'expired' }).where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId), eq(orders.paymentState, 'open')));
}

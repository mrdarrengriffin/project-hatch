import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { orderCounters, orderStatuses, orders, stockItems, type Channel } from '~/db/schema';
import type { Db } from '~/server/db';
import { notifyTruck } from '~/modules/live/notify';
import type { PricedBasket } from '~/modules/catalogue/pricing/types';
import { crossedLowStock, type StockUse } from '~/modules/inventory/stock';
import { businessDate } from '~/server/time';

export const MAX_ORDER_NUMBER = 999;
/** Pending orders older than this are cancelled by the cron job. */
export const PENDING_TTL_MS = 15 * 60 * 1000;

export type Order = typeof orders.$inferSelect;

export async function createPendingOrder(db: Db, tenantId: string, channel: Channel, basket: PricedBasket) {
  const [order] = await db
    .insert(orders)
    .values({ tenantId, channel, totalPence: basket.totalPence, snapshot: basket })
    .returning();
  return order!;
}

export async function getOrder(db: Db, tenantId: string, orderId: string): Promise<Order | null> {
  return (
    (await db.query.orders.findFirst({ where: and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)) })) ?? null
  );
}

/** Allocates the next daily order number (1-999, wrapping) atomically. */
async function allocateOrderNumber(db: Db, tenantId: string, date: string): Promise<number> {
  const [row] = await db
    .insert(orderCounters)
    .values({ tenantId, businessDate: date, last: 1 })
    .onConflictDoUpdate({
      target: [orderCounters.tenantId, orderCounters.businessDate],
      set: { last: sql`CASE WHEN ${orderCounters.last} >= ${MAX_ORDER_NUMBER} THEN 1 ELSE ${orderCounters.last} + 1 END` },
    })
    .returning({ last: orderCounters.last });
  return row!.last;
}

async function firstOpenStatusId(db: Db, tenantId: string): Promise<string | null> {
  const status = await db.query.orderStatuses.findFirst({
    where: and(eq(orderStatuses.tenantId, tenantId), eq(orderStatuses.isClosed, false)),
    orderBy: asc(orderStatuses.sort),
  });
  return status?.id ?? null;
}

/**
 * Marks a pending order paid: called only from the payment webhook (or the simulated provider).
 * Idempotent: a repeated webhook for an already-paid order is a no-op.
 */
export async function markOrderPaid(db: Db, tenantId: string, orderId: string, paymentRef: string) {
  const claimed = await db
    .update(orders)
    .set({ paymentState: 'paid', paymentRef, paidAt: new Date() })
    .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId), eq(orders.paymentState, 'pending')))
    .returning({ id: orders.id });
  if (claimed.length === 0) return getOrder(db, tenantId, orderId);

  const date = businessDate();
  const number = await allocateOrderNumber(db, tenantId, date);
  const statusId = await firstOpenStatusId(db, tenantId);
  const [order] = await db
    .update(orders)
    .set({ number, businessDate: date, statusId })
    .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
    .returning();

  // TODO: queue the CloudPRNT print job here; fire `order.paid` for plugins.
  await notifyTruck(tenantId, { type: 'order.paid', orderId });
  await takeStock(db, tenantId, order!.snapshot.stockUsed ?? []);
  return order!;
}

/**
 * Take a paid order's stock (from its snapshot, so later recipe edits don't matter) in one batch.
 * The payment is already approved, so a count may go below zero if two kiosks sold the last item at
 * once: that is logged, never an error. Then refresh menus, and warn the kitchen about items that just
 * reached their low-stock level.
 */
async function takeStock(db: Db, tenantId: string, used: readonly StockUse[]) {
  if (used.length === 0) return;
  try {
    const updates = used.map((u) =>
      db
        .update(stockItems)
        .set({ quantity: sql`${stockItems.quantity} - ${u.qty}` })
        .where(and(eq(stockItems.tenantId, tenantId), eq(stockItems.id, u.stockItemId)))
        .returning(),
    );
    const [first, ...rest] = updates;
    const after = (await db.batch([first!, ...rest])).flat();
    for (const item of after) {
      if (item.quantity < 0) console.warn('Stock below zero after a paid order', { tenantId, item: item.name, quantity: item.quantity });
    }
    const low = crossedLowStock(after, new Map(used.map((u) => [u.stockItemId, u.qty])));
    await notifyTruck(tenantId, { type: 'menu.changed' });
    if (low.length) {
      await notifyTruck(tenantId, {
        type: 'stock.low',
        items: after.filter((i) => low.includes(i.id)).map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
      });
    }
  } catch (error) {
    // Never fail a paid order over stock keeping.
    console.error('Taking stock failed', { tenantId, used, error });
  }
}

export async function markOrderFailed(db: Db, tenantId: string, orderId: string, state: 'failed' | 'cancelled') {
  await db
    .update(orders)
    .set({ paymentState: state })
    .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId), eq(orders.paymentState, 'pending')));
}

/** Paid orders whose status is still open, oldest first: what the KDS shows. */
export async function listOpenOrders(db: Db, tenantId: string) {
  const rows = await db
    .select({ order: orders, status: orderStatuses })
    .from(orders)
    .leftJoin(orderStatuses, eq(orders.statusId, orderStatuses.id))
    .where(and(eq(orders.tenantId, tenantId), eq(orders.paymentState, 'paid')))
    .orderBy(asc(orders.paidAt));
  return rows.filter((r) => !r.status?.isClosed);
}

export async function listStatuses(db: Db, tenantId: string) {
  return db.select().from(orderStatuses).where(eq(orderStatuses.tenantId, tenantId)).orderBy(asc(orderStatuses.sort));
}

/** Moves an order to the next status by sort order. */
export async function advanceOrderStatus(db: Db, tenantId: string, orderId: string) {
  const order = await getOrder(db, tenantId, orderId);
  if (!order || order.paymentState !== 'paid') return null;
  const statuses = await listStatuses(db, tenantId);
  const index = statuses.findIndex((s) => s.id === order.statusId);
  const next = statuses[index + 1];
  if (!next) return order;
  const [updated] = await db
    .update(orders)
    .set({ statusId: next.id })
    .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
    .returning();
  await notifyTruck(tenantId, { type: 'order.status_changed', orderId, statusId: next.id });
  return updated!;
}

/** Cron: cancel pending orders nobody paid for. Returns how many were expired. */
export async function expireStalePendingOrders(db: Db, now = Date.now()) {
  const expired = await db
    .update(orders)
    .set({ paymentState: 'cancelled' })
    .where(and(eq(orders.paymentState, 'pending'), lt(orders.createdAt, new Date(now - PENDING_TTL_MS))))
    .returning({ id: orders.id });
  return expired.length;
}

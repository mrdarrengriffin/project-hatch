import { and, gt, lt, ne, or, sql } from 'drizzle-orm';
import { issues, orders } from '~/db/schema';
import type { Db } from '~/server/db';
import { londonHour } from '~/server/time';

/** How long a customer's name, and phone number if asked for, stays on their order (D76): long enough for a refund, a complaint or a card dispute. */
export const KEEP_NAMES_DAYS = 30;

/**
 * Scheduled job: take customers' names and phone numbers off orders, and off staff reports about an order, after KEEP_NAMES_DAYS (from
 * collection, when that was booked for a later day). The order itself stays, for reports and tax. Nightly, in the small hours (London), as it reads every order; Run now in the
 * Console runs it whenever.
 */
export async function removeOldNames(db: Db, manual: boolean, now = Date.now()): Promise<number | void> {
  if (!manual && londonHour(now) !== 3) return;
  const before = new Date(now - KEEP_NAMES_DAYS * 86_400_000);
  const [named] = await db.batch([
    db.update(orders).set({ customerName: '', customerPhone: '' }).where(and(or(ne(orders.customerName, ''), ne(orders.customerPhone, '')), lt(sql`coalesce(${orders.collectAt}, ${orders.createdAt})`, before.getTime()))).returning({ id: orders.id }),
    // "#12 Sam" becomes "#12".
    db
      .update(issues)
      .set({ orderLabel: sql`substr(${issues.orderLabel}, 1, instr(${issues.orderLabel}, ' ') - 1)` })
      .where(and(gt(sql`instr(${issues.orderLabel}, ' ')`, 0), lt(issues.createdAt, before))),
  ]);
  return named.length;
}

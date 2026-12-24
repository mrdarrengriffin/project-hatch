import { and, desc, eq, gte, inArray, isNotNull, lt, lte, type SQL } from 'drizzle-orm';
import { adjustments, orderLines, orders, payments, refunds, tradingSessions } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { notFound } from '~/server/errors';
import { businessDate } from '~/server/time';
import { dayStartsAt } from '~/modules/settings/service';
import { inChunks } from '~/server/chunks';
import { listOrders } from '~/modules/orders/service';
import { expectedCash, splitTestOrders, summarise, type ReportRefund, type Summary } from './summarise';
import { isUpcoming } from '~/modules/slots/plan';
import { dayFigures, kitchenGotIt, weekBefore, type DayFigures } from './today';

export interface ReportScope {
  brandId?: string | null;
  sessionId?: string | null;
  /** Business dates, YYYY-MM-DD, inclusive. */
  from?: string | null;
  to?: string | null;
}

/** Every figure for the orders that reached the kitchen in `scope`, and the refunds made in it (see `summarise`). */
export async function buildReport(ctx: Ctx, scope: ReportScope): Promise<Summary> {
  const where: SQL[] = [eq(orders.tenantId, ctx.tenantId), isNotNull(orders.placedAt)];
  if (scope.brandId) where.push(eq(orders.brandId, scope.brandId));
  if (scope.sessionId) where.push(eq(orders.sessionId, scope.sessionId));
  if (scope.from) where.push(gte(orders.businessDate, scope.from));
  if (scope.to) where.push(lte(orders.businessDate, scope.to));
  // Test-mode orders (D44) are left out of every figure; the report says how many.
  const { real: rows, testOrders } = splitTestOrders(await ctx.db.select().from(orders).where(and(...where)));
  const ids = rows.map((o) => o.id);
  const t = ctx.tenantId;
  const [pays, adjs, lines, refundRows] = await Promise.all([
    inChunks(ids, (c) => ctx.db.select().from(payments).where(and(eq(payments.tenantId, t), inArray(payments.orderId, c)))),
    inChunks(ids, (c) => ctx.db.select().from(adjustments).where(and(eq(adjustments.tenantId, t), inArray(adjustments.orderId, c)))),
    inChunks(ids, (c) => ctx.db.select().from(orderLines).where(and(eq(orderLines.tenantId, t), inArray(orderLines.orderId, c)))),
    refundsMadeIn(ctx, scope),
  ]);
  return summarise({ orders: rows, payments: pays, refunds: refundRows, adjustments: adjs, lines, testOrders });
}

/**
 * Refunds made in the scope (#49, A5): by when the money left, not when the order was taken, so a cash refund today
 * is in today's cash-up and never changes a closed one. A shift's are those made while it was open, on its brand.
 */
async function refundsMadeIn(ctx: Ctx, scope: ReportScope): Promise<ReportRefund[]> {
  const where: SQL[] = [eq(refunds.tenantId, ctx.tenantId), eq(refunds.state, 'completed'), eq(orders.test, false)];
  let brandId = scope.brandId ?? null;
  if (scope.sessionId) {
    const session = await ctx.db.query.tradingSessions.findFirst({ where: and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.id, scope.sessionId)) });
    if (!session) return [];
    brandId = session.brandId;
    where.push(gte(refunds.createdAt, session.openedAt));
    if (session.closedAt) where.push(lt(refunds.createdAt, session.closedAt));
  }
  // Business dates to a window of instants a day wider each side; the exact day is checked below.
  if (scope.from) where.push(gte(refunds.createdAt, new Date(Date.parse(`${scope.from}T00:00:00Z`) - 86_400_000)));
  if (scope.to) where.push(lt(refunds.createdAt, new Date(Date.parse(`${scope.to}T00:00:00Z`) + 2 * 86_400_000)));
  if (brandId) where.push(eq(payments.brandId, brandId));
  const rows = await ctx.db
    .select({ refund: refunds, tender: payments.tender, order: { paymentState: orders.paymentState, totalPence: orders.totalPence, taxPence: orders.taxPence } })
    .from(refunds)
    .innerJoin(payments, eq(payments.id, refunds.paymentId))
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(and(...where));
  const startsAt = await dayStartsAt(ctx);
  return rows
    .filter(({ refund }) => {
      const day = businessDate(refund.createdAt, startsAt);
      return (!scope.from || day >= scope.from) && (!scope.to || day <= scope.to);
    })
    .map(({ refund, tender, order }) => ({ tender, amountPence: refund.amountPence, state: refund.state, order }));
}

export type Session = typeof tradingSessions.$inferSelect;

export async function listSessions(ctx: Ctx, brandId: string, limit = 60): Promise<Session[]> {
  return ctx.db
    .select()
    .from(tradingSessions)
    .where(and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.brandId, brandId)))
    .orderBy(desc(tradingSessions.openedAt))
    .limit(limit);
}

/** The end-of-day report: one trading session's figures, with the cash-up. */
export async function sessionReport(ctx: Ctx, sessionId: string) {
  const session = await ctx.db.query.tradingSessions.findFirst({ where: and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.id, sessionId)) });
  if (!session) throw notFound('Shift');
  const summary = await buildReport(ctx, { sessionId });
  const expected = expectedCash(session.openingFloatPence, summary);
  return {
    session,
    summary,
    cash: {
      floatPence: session.openingFloatPence,
      expectedPence: expected,
      countedPence: session.countedCashPence,
      differencePence: session.countedCashPence === null ? null : session.countedCashPence - expected,
    },
  };
}

/** Today at a glance (the Today page, #28): today's figures and last week's, for comparing. */
export interface TodayGlance {
  today: DayFigures;
  /** Last week, same weekday, up to this time of day. */
  lastWeekSoFar: DayFigures;
  /** Last week, the whole day (for the chart). */
  lastWeek: DayFigures;
  /** Test-mode orders today, left out of every figure (D44). */
  testOrders: number;
  /** Booked for later today: in the figures once they join the kitchen's queue. */
  upcoming: number;
}

export async function todayGlance(ctx: Ctx, brandId: string, date: string, now = new Date()): Promise<TodayGlance> {
  const [todayRows, lastRows] = await Promise.all([listOrders(ctx, { brandId, date }, 2000), listOrders(ctx, { brandId, date: weekBefore(date) }, 2000)]);
  const toDay = (rows: typeof todayRows) => {
    const { real, testOrders } = splitTestOrders(rows.map((r) => ({ ...r, test: r.order.test })));
    return { orders: real.map((r) => ({ paymentState: r.order.paymentState, totalPence: r.order.totalPence, at: kitchenGotIt(r.order) })), testOrders };
  };
  const later = todayRows.filter((r) => isUpcoming(r.order, now.getTime()));
  const t = toDay(todayRows.filter((r) => !later.includes(r)));
  const l = toDay(lastRows);
  return { today: dayFigures(t.orders), lastWeekSoFar: dayFigures(l.orders, now), lastWeek: dayFigures(l.orders), testOrders: t.testOrders, upcoming: later.filter((r) => !r.order.test && r.order.paymentState !== 'voided').length };
}

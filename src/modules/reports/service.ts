import { and, desc, eq, gte, inArray, isNotNull, lte, type SQL } from 'drizzle-orm';
import { adjustments, orderLines, orders, payments, refunds, tradingSessions } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { notFound } from '~/server/errors';
import { expectedCash, splitTestOrders, summarise, type Summary } from './summarise';

export interface ReportScope {
  brandId?: string | null;
  sessionId?: string | null;
  /** Business dates, YYYY-MM-DD, inclusive. */
  from?: string | null;
  to?: string | null;
}

/** Every figure for the orders that reached the kitchen in `scope` (see `summarise` for the definitions). */
export async function buildReport(ctx: Ctx, scope: ReportScope): Promise<Summary> {
  const where: SQL[] = [eq(orders.tenantId, ctx.tenantId), isNotNull(orders.placedAt)];
  if (scope.brandId) where.push(eq(orders.brandId, scope.brandId));
  if (scope.sessionId) where.push(eq(orders.sessionId, scope.sessionId));
  if (scope.from) where.push(gte(orders.businessDate, scope.from));
  if (scope.to) where.push(lte(orders.businessDate, scope.to));
  // Test-mode orders (D44) are left out of every figure; the report says how many.
  const { real: rows, testOrders } = splitTestOrders(await ctx.db.select().from(orders).where(and(...where)));
  const ids = rows.map((o) => o.id);
  if (!ids.length) return summarise({ orders: [], payments: [], refunds: [], adjustments: [], lines: [], testOrders });

  // D1 limits bound parameters per query; chunk the id lists.
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90));
  const t = ctx.tenantId;
  const [pays, adjs, lines] = await Promise.all([
    Promise.all(chunks.map((c) => ctx.db.select().from(payments).where(and(eq(payments.tenantId, t), inArray(payments.orderId, c))))).then((r) => r.flat()),
    Promise.all(chunks.map((c) => ctx.db.select().from(adjustments).where(and(eq(adjustments.tenantId, t), inArray(adjustments.orderId, c))))).then((r) => r.flat()),
    Promise.all(chunks.map((c) => ctx.db.select().from(orderLines).where(and(eq(orderLines.tenantId, t), inArray(orderLines.orderId, c))))).then((r) => r.flat()),
  ]);
  const payIds = pays.map((p) => p.id);
  const refundRows = payIds.length
    ? (
        await Promise.all(
          Array.from({ length: Math.ceil(payIds.length / 90) }, (_, i) =>
            ctx.db.select().from(refunds).where(and(eq(refunds.tenantId, t), inArray(refunds.paymentId, payIds.slice(i * 90, i * 90 + 90)))),
          ),
        )
      ).flat()
    : [];
  const tenderOf = new Map(pays.map((p) => [p.id, p.tender]));
  return summarise({
    orders: rows,
    payments: pays,
    refunds: refundRows.map((r) => ({ ...r, tender: tenderOf.get(r.paymentId) ?? 'unknown' })),
    adjustments: adjs,
    lines,
    testOrders,
  });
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

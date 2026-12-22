import { env } from 'cloudflare:workers';
import { businessToday } from '~/modules/settings/service';
import { and, desc, eq, inArray, max, ne, sql } from 'drizzle-orm';
import type { Db } from '~/server/db';
import type { Ctx } from '~/server/context';
import { AppError } from '~/server/errors';
import { currentRequestId, log } from '~/server/log';
import { londonTime } from '~/server/time';
import { storeImage } from '~/server/media/images';
import { formatPence } from '~/modules/catalogue/pricing/price-basket';
import { orderLines, orders, type PaymentState } from '~/modules/orders/schema';
import { tenants } from '~/modules/tenancy/schema';
import { setDetailedLogging } from '~/modules/logs/service';
import { issues } from './schema';
import { AREA_NAMES, issueRef, needsOrder, severityName, STATUS_NAMES, type IssueArea, type IssueSeverity, type IssueStatus } from './rules';

export type Issue = typeof issues.$inferSelect;

export interface NewIssue {
  area: IssueArea;
  severity: IssueSeverity;
  message: string;
  orderId?: string | null;
  page?: string;
  keepLogs?: boolean;
  photo?: File | null;
}

/** One line of a business's reports, as staff see them after sending. */
export interface IssueLine {
  ref: string;
  /** When it was sent: "Mon 21 Dec". */
  sent: string;
  area: string;
  order: string | null;
  message: string;
  status: IssueStatus;
  statusName: string;
}

const sentDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });

const line = (i: Issue): IssueLine => ({
  ref: issueRef(i.number),
  sent: sentDay.format(i.createdAt),
  area: AREA_NAMES[i.area],
  order: i.orderLabel,
  message: i.message.length > 90 ? `${i.message.slice(0, 89)}…` : i.message,
  status: i.status,
  statusName: STATUS_NAMES[i.status],
});

function reporterOf(ctx: Ctx): { source: 'admin' | 'kds'; reporter: string } {
  if (ctx.user) return { source: 'admin', reporter: `${ctx.user.name} (${ctx.user.role})` };
  if (ctx.device) return { source: 'kds', reporter: `Kitchen display “${ctx.device.name}”` };
  return { source: 'admin', reporter: '' };
}

/**
 * Save a staff report with what Hatch knows about it, and keep detailed logs for the next hour when asked. The
 * report is the point: a photo or the logging switch that fails is logged and the report still goes in.
 */
export async function reportIssue(ctx: Ctx, input: NewIssue): Promise<{ ref: string; mine: IssueLine[] }> {
  const message = input.message.trim();
  if (message.length < 4) throw new AppError('Tell us a little about what happened.', 'invalid');
  let orderId: string | null = null;
  let orderLabel: string | null = null;
  if (needsOrder(input.area) && input.orderId) {
    const [o] = await ctx.db
      .select({ id: orders.id, number: orders.number, name: orders.customerName })
      .from(orders)
      .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, input.orderId)));
    if (!o) throw new AppError('That order wasn’t found.', 'not_found');
    orderId = o.id;
    orderLabel = `#${o.number ?? '–'}${o.name ? ` ${o.name}` : ''}`;
  }
  let photoKey: string | null = null;
  if (input.photo && input.photo.size) {
    try {
      photoKey = await storeImage(env.MEDIA, ctx.tenantId, input.photo);
    } catch (err) {
      if (err instanceof AppError) throw err;
      log.warn('A reported issue’s photo couldn’t be stored', undefined, err);
    }
  }
  const { source, reporter } = reporterOf(ctx);
  const values = {
    tenantId: ctx.tenantId,
    area: input.area,
    severity: input.severity,
    message: message.slice(0, 2000),
    orderId,
    orderLabel,
    photoKey,
    page: (input.page ?? '').slice(0, 200),
    source,
    reporter,
    requestId: currentRequestId(),
    detailedLogs: !!input.keepLogs,
  };
  // The next number for this business; a clash with a report sent at the same moment takes the one after.
  let number = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const [row] = await ctx.db.select({ n: max(issues.number) }).from(issues).where(eq(issues.tenantId, ctx.tenantId));
    number = (row?.n ?? 0) + 1;
    try {
      await ctx.db.insert(issues).values({ ...values, number });
      break;
    } catch (err) {
      if (attempt === 2 || !String(err).includes('UNIQUE')) throw err;
    }
  }
  if (input.keepLogs) await setDetailedLogging(ctx.db, ctx.tenantId, true).catch((err) => log.warn('Detailed logging couldn’t be switched on', undefined, err));
  // The order's number only: the label also has the customer's name, which stays out of logs (#48, B9).
  log.warn(`Staff reported an issue: ${AREA_NAMES[input.area]}`, { ref: issueRef(number), severity: severityName(input.area, input.severity), order: orderLabel?.split(' ')[0] ?? null });
  return { ref: issueRef(number), mine: await recentIssues(ctx) };
}

/** This business's latest reports and where each has got to. */
export async function recentIssues(ctx: Ctx, limit = 10): Promise<IssueLine[]> {
  const rows = await ctx.db.select().from(issues).where(eq(issues.tenantId, ctx.tenantId)).orderBy(desc(issues.createdAt)).limit(limit);
  return rows.map(line);
}

const STATE_WORDS: Partial<Record<PaymentState, string>> = {
  paid: 'Paid',
  awaiting_cash: 'Cash due',
  awaiting_card: 'Card due',
  awaiting_payment: 'Due at the window',
  part_refunded: 'Part refunded',
  refunded: 'Refunded',
  payment_cancelled: 'Payment cancelled',
  voided: 'Voided',
  comped: 'Free',
};
const CHANNEL_WORDS = { kiosk: 'Kiosk', qr: 'Phone', web: 'Online', staff: 'Staff' } as const;

export interface PickableOrder {
  id: string;
  number: number | null;
  name: string;
  what: string;
  at: string;
  total: string;
  how: string;
}

/** Today's orders that reached the kitchen, newest first, for "Which order?". */
export async function ordersToReport(ctx: Ctx, limit = 60): Promise<PickableOrder[]> {
  const rows = await ctx.db
    .select()
    .from(orders)
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.businessDate, await businessToday(ctx)), inArray(orders.paymentState, Object.keys(STATE_WORDS) as PaymentState[])))
    .orderBy(desc(orders.createdAt))
    .limit(limit);
  if (!rows.length) return [];
  const lines = await ctx.db
    .select({ orderId: orderLines.orderId, name: orderLines.itemName, qty: orderLines.quantity })
    .from(orderLines)
    .where(and(eq(orderLines.tenantId, ctx.tenantId), inArray(orderLines.orderId, rows.map((r) => r.id))));
  const what = new Map<string, string[]>();
  for (const l of lines) what.set(l.orderId, [...(what.get(l.orderId) ?? []), l.qty > 1 ? `${l.qty}× ${l.name}` : l.name]);
  return rows.map((o) => ({
    id: o.id,
    number: o.number,
    name: o.customerName,
    what: (what.get(o.id) ?? []).join(', '),
    at: londonTime((o.placedAt ?? o.createdAt).getTime()),
    total: formatPence(o.totalPence),
    how: `${STATE_WORDS[o.paymentState] ?? ''} · ${CHANNEL_WORDS[o.channel]}`,
  }));
}

// ---------- The Console ----------

export interface ConsoleIssue extends Issue {
  business: string;
}

/** Reports for the Console, newest first: open ones only unless `all`. */
export async function listIssues(db: Db, opts: { tenantId?: string; all?: boolean; limit?: number } = {}): Promise<ConsoleIssue[]> {
  const where = [opts.tenantId ? eq(issues.tenantId, opts.tenantId) : undefined, opts.all ? undefined : ne(issues.status, 'fixed')].filter((w) => !!w);
  const rows = await db
    .select({ issue: issues, business: tenants.name })
    .from(issues)
    .leftJoin(tenants, eq(issues.tenantId, tenants.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(issues.createdAt))
    .limit(opts.limit ?? 100);
  return rows.map((r) => ({ ...r.issue, business: r.business ?? 'Not known' }));
}

/** Reports not yet fixed, for the Console's nav and health board. */
export async function openIssueCount(db: Db): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)` }).from(issues).where(ne(issues.status, 'fixed'));
  return row?.n ?? 0;
}

export async function getIssue(db: Db, id: string): Promise<Issue | null> {
  const [row] = await db.select().from(issues).where(eq(issues.id, id));
  return row ?? null;
}

export async function setIssueStatus(db: Db, id: string, status: IssueStatus): Promise<void> {
  await db.update(issues).set({ status, statusChangedAt: new Date() }).where(eq(issues.id, id));
}

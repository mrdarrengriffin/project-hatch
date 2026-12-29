import { and, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { orderAlerts, orders, orderStatuses, platformSettings } from '~/db/schema';
import { formatPence } from '~/modules/catalogue/pricing/price-basket';
import { isLang, translate } from '~/modules/kiosk/words';
import { REMIND_BEFORE } from '~/modules/orders/calendar';
import { getOrder, listStatuses, PLACED_STATES, type Order } from '~/modules/orders/service';
import { hasFeature } from '~/modules/features/service';
import { reportProblem } from '~/modules/problems/service';
import { phoneSettings, slotSettings } from '~/modules/settings/groups';
import { getSettings } from '~/modules/settings/service';
import { slotLabel } from '~/modules/slots/label';
import { getLocation } from '~/modules/tenancy/service';
import { ctxForTenant, type Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { alertMessage, type AlertKind } from './messages';
import { isPushService, newPushKeys, sendPush, type PushKeys } from './web-push';

/**
 * Notifications on the customer's own phone about one order (#59, D90): time to collect, its time changed, and ready.
 * Never adverts. A phone asks per order, and is forgotten a day later. Nothing here may stop an order: sending never throws.
 */
type Alert = typeof orderAlerts.$inferSelect;

const KEYS = 'push.keys';
const PER_ORDER = 5;
const MINUTE = 60_000;

/** This server's signing keys, made the first time they're needed. */
export async function pushKeys(db: Db): Promise<PushKeys> {
  const read = async () => (await db.select().from(platformSettings).where(eq(platformSettings.key, KEYS)))[0]?.value as PushKeys | undefined;
  const have = await read();
  if (have) return have;
  // Two at once: the first one's keys stay.
  await db.insert(platformSettings).values({ key: KEYS, value: await newPushKeys(), updatedAt: new Date() }).onConflictDoNothing();
  return (await read())!;
}

/** Whether the business has notifications at all: the Console gives them (D91). */
export const hasAlerts = (ctx: Ctx) => hasFeature(ctx, 'notifications');

/** Whether a phone could be told this order is ready: the owner offers it and has marked a status that says so. */
export async function offersReady(ctx: Ctx): Promise<boolean> {
  if (!(await hasAlerts(ctx))) return false;
  const [settings, statuses] = await Promise.all([getSettings(ctx, phoneSettings), listStatuses(ctx)]);
  return settings.offerReady && statuses.some((s) => s.ready && !s.closed);
}

export interface AlertInput {
  orderId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: string;
  before: number | null;
}

export async function saveAlert(ctx: Ctx, input: AlertInput, origin: string, now = Date.now()): Promise<void> {
  const order = (await hasAlerts(ctx)) && (await getOrder(ctx, input.orderId));
  if (!order || order.channel !== 'qr') throw notFound('Order');
  const [slots, ready, statuses] = await Promise.all([getSettings(ctx, slotSettings), offersReady(ctx), listStatuses(ctx)]);
  if (!PLACED_STATES.includes(order.paymentState) || statuses.find((s) => s.id === order.statusId)?.closed) throw new AppError('This order is finished.', 'conflict');
  if (!isPushService(input.endpoint)) throw new AppError('Notifications don’t work in this browser.');
  const known = REMIND_BEFORE.find((m) => m === input.before);
  const remindBefore = known && slots.offerReminder && order.collectAt && order.collectAt.getTime() - known * MINUTE > now ? known : null;
  if (!remindBefore && !ready) throw new AppError('It’s too late for a reminder.', 'conflict');
  const others = await ctx.db.$count(orderAlerts, and(eq(orderAlerts.tenantId, ctx.tenantId), eq(orderAlerts.orderId, order.id), sql`${orderAlerts.endpoint} <> ${input.endpoint}`));
  if (others >= PER_ORDER) throw new AppError('Too many phones are following this order.', 'conflict');
  const values = { p256dh: input.p256dh, auth: input.auth, origin, lang: isLang(input.lang) ? input.lang : 'en', remindBefore, remindedAt: null };
  await ctx.db
    .insert(orderAlerts)
    .values({ tenantId: ctx.tenantId, orderId: order.id, endpoint: input.endpoint, ...values })
    .onConflictDoUpdate({ target: [orderAlerts.orderId, orderAlerts.endpoint], set: values });
}

export async function removeAlert(ctx: Ctx, orderId: string, endpoint: string): Promise<void> {
  await ctx.db.delete(orderAlerts).where(and(eq(orderAlerts.tenantId, ctx.tenantId), eq(orderAlerts.orderId, orderId), eq(orderAlerts.endpoint, endpoint)));
}

const alertsFor = (ctx: Ctx, orderId: string) => ctx.db.select().from(orderAlerts).where(and(eq(orderAlerts.tenantId, ctx.tenantId), eq(orderAlerts.orderId, orderId)));

async function send(ctx: Ctx, kind: AlertKind, order: Order, alerts: Alert[], seconds: number): Promise<void> {
  // Taken away in the Console since the phone asked: nothing more is sent.
  if (!alerts.length || !(await hasAlerts(ctx))) return;
  const [keys, slots, place] = await Promise.all([pushKeys(ctx.db), getSettings(ctx, slotSettings), order.locationId ? getLocation(ctx, order.locationId) : null]);
  const facts = {
    orderId: order.id,
    number: String(order.number ?? ''),
    time: order.collectAt ? slotLabel(order.collectAt.getTime(), slots.showAs, Number(slots.lengthMinutes)) : '',
    place: place?.name ?? '',
    pay: order.paymentState === 'awaiting_payment' ? `Pay ${formatPence(order.totalPence)} at the window` : '',
  };
  await Promise.all(
    alerts.map(async (a) => {
      try {
        const message = alertMessage(kind, facts, (s) => translate(isLang(a.lang) ? a.lang : 'en', s));
        if ((await sendPush(a, message, keys, a.origin, seconds)) === 'gone') await ctx.db.delete(orderAlerts).where(and(eq(orderAlerts.tenantId, ctx.tenantId), eq(orderAlerts.id, a.id)));
      } catch (error) {
        await reportProblem(ctx.db, ctx.tenantId, 'live', 'Sending a customer’s notification failed', error);
      }
    }),
  );
}

/** Run `work`, keeping any failure away from the order it's about. */
async function quietly(ctx: Ctx, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    await reportProblem(ctx.db, ctx.tenantId, 'live', 'Sending customers’ notifications failed', error).catch(() => {});
  }
}

/** The order moved to another status: say so once if that's one the owner marked "Ready to collect". */
export const tellReady = (ctx: Ctx, orderId: string, statusId: string) =>
  quietly(ctx, async () => {
    const waiting = (await alertsFor(ctx, orderId)).filter((a) => !a.readyAt);
    if (!waiting.length || !(await getSettings(ctx, phoneSettings)).offerReady) return;
    const status = (await listStatuses(ctx)).find((s) => s.id === statusId);
    if (!status?.ready || status.closed) return;
    const claimed = await ctx.db.update(orderAlerts).set({ readyAt: new Date(), remindedAt: sql`coalesce(${orderAlerts.remindedAt}, ${Date.now()})` }).where(and(eq(orderAlerts.tenantId, ctx.tenantId), inArray(orderAlerts.id, waiting.map((a) => a.id)), isNull(orderAlerts.readyAt))).returning();
    const order = await getOrder(ctx, orderId);
    if (order) await send(ctx, 'ready', order, claimed, 30 * 60);
  });

/** Staff gave the order another time: say so, and remind again if the new reminder is still to come. */
export const tellMoved = (ctx: Ctx, orderId: string, now = Date.now()) =>
  quietly(ctx, async () => {
    const [order, alerts] = await Promise.all([getOrder(ctx, orderId), alertsFor(ctx, orderId)]);
    if (!order?.collectAt || !alerts.length) return;
    const at = order.collectAt.getTime();
    await ctx.db
      .update(orderAlerts)
      .set({ remindedAt: sql`case when ${at} - ${orderAlerts.remindBefore} * ${MINUTE} > ${now} then null else ${now} end` })
      .where(and(eq(orderAlerts.tenantId, ctx.tenantId), eq(orderAlerts.orderId, orderId)));
    await send(ctx, 'moved', order, alerts, (at - now) / 1000);
  });

/**
 * "Time to collect" for every order whose reminder is due, for one business or all. Runs every 30 seconds while a business
 * trades, and every 5 minutes for all of them; each reminder is claimed first, so it's only sent once.
 */
export async function sendDueReminders(db: Db, only?: Ctx, now = Date.now()): Promise<number> {
  const due = await db
    .select({ alert: orderAlerts, order: orders })
    .from(orderAlerts)
    .innerJoin(orders, eq(orders.id, orderAlerts.orderId))
    .leftJoin(orderStatuses, eq(orderStatuses.id, orders.statusId))
    .where(
      and(
        only && eq(orderAlerts.tenantId, only.tenantId),
        isNull(orderAlerts.remindedAt),
        isNotNull(orderAlerts.remindBefore),
        gt(orders.collectAt, new Date(now)),
        sql`${orders.collectAt} - ${orderAlerts.remindBefore} * ${MINUTE} <= ${now}`,
        inArray(orders.paymentState, PLACED_STATES),
        or(isNull(orderStatuses.closed), eq(orderStatuses.closed, false)),
      ),
    )
    .limit(200);
  const ctxs = new Map<string, Ctx>();
  let sent = 0;
  for (const { alert, order } of due) {
    let ctx = only ?? ctxs.get(alert.tenantId);
    if (!ctx) {
      const tenant = await db.query.tenants.findFirst({ where: (t, { eq }) => eq(t.id, alert.tenantId) });
      if (!tenant) continue;
      ctxs.set(alert.tenantId, (ctx = ctxForTenant(db, tenant)));
    }
    const mine = ctx;
    const claimed = await db.update(orderAlerts).set({ remindedAt: new Date(now) }).where(and(eq(orderAlerts.tenantId, mine.tenantId), eq(orderAlerts.id, alert.id), isNull(orderAlerts.remindedAt))).returning();
    if (!claimed.length) continue;
    await quietly(mine, () => send(mine, 'time', order, claimed, (order.collectAt!.getTime() - now) / 1000));
    sent += 1;
  }
  return sent;
}

/** Scheduled job: due reminders for every business, then forget phones a day after their order. */
export async function remindAndForget(db: Db, now = Date.now()): Promise<number> {
  const sent = await sendDueReminders(db, undefined, now);
  await db.delete(orderAlerts).where(sql`${orderAlerts.orderId} in (select id from orders where coalesce(collect_at, created_at) < ${now - 86_400_000})`);
  return sent;
}

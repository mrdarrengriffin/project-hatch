import { and, eq, gte, inArray, isNull, lt, lte, notInArray, or } from 'drizzle-orm';
import { orderEvents, orders, orderStatuses, waitModels } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { getSettings } from '~/modules/settings/service';
import { orderingSettings } from '~/modules/settings/groups';
import { inTestMode } from '~/modules/payments/connections';
import { londonHour } from '~/server/time';
import { currentSession } from '~/modules/sessions/service';
import { busyBadge, estimateMinutes, fitWait, madeStatusIds, samplesFrom, type Badge, type MadeOrder, type WaitModel } from './wait';

/** How far back the learning looks. */
const LEARN_DAYS = 28;
/** A brand's learned numbers are refreshed once they're this old (the job runs every few minutes). */
const RELEARN_AFTER_MS = 20 * 3600_000;
const PLACED: string[] = ['awaiting_cash', 'awaiting_card', 'awaiting_payment', 'paid', 'part_refunded', 'comped'];

/**
 * Orders in the kitchen right now: placed in the trading session that's open, not yet at a closed status (#50, B4).
 * A ticket left from last night doesn't count this morning, and only today's orders are read.
 */
export async function ordersWaiting(ctx: Ctx, brandId: string): Promise<number> {
  const [statuses, test, session] = await Promise.all([
    ctx.db.select({ id: orderStatuses.id, sort: orderStatuses.sort, closed: orderStatuses.closed }).from(orderStatuses).where(eq(orderStatuses.tenantId, ctx.tenantId)),
    inTestMode(ctx),
    currentSession(ctx, brandId),
  ]);
  if (!session) return 0;
  const made = [...madeStatusIds(statuses)];
  const rows = await ctx.db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, ctx.tenantId),
        eq(orders.brandId, brandId),
        eq(orders.sessionId, session.id),
        eq(orders.test, test),
        // One booked for later counts once it joins the queue (#58).
        or(isNull(orders.queueAt), lte(orders.queueAt, new Date())),
        inArray(orders.paymentState, PLACED as never[]),
        ...(made.length ? [notInArray(orders.statusId, made)] : []),
      ),
    );
  return rows.length;
}

/**
 * The kiosk's busy badge for a brand (#16, D59), or null when there's nothing to show. The Busy switch overrides it;
 * otherwise the estimate counts the orders waiting now, with the learned numbers when chosen and there are some, else
 * the staff's.
 */
export async function kioskBadge(ctx: Ctx, brandId: string, locationId?: string | null): Promise<Badge | null> {
  const cfg = await getSettings(ctx, orderingSettings, { brandId, locationId: locationId ?? undefined });
  const switchedOn = cfg.busyStatus === 'busy';
  if (!switchedOn && cfg.showBusy === 'never') return null;
  const minutes = switchedOn ? 0 : (await waitNow(ctx, brandId, locationId)).minutes;
  return busyBadge(minutes, switchedOn, cfg);
}

/** Orders waiting now and the wait for a new order, as the kiosk works it out (D59); the Today page shows it too. */
export async function waitNow(ctx: Ctx, brandId: string, locationId?: string | null): Promise<{ waiting: number; minutes: number }> {
  const cfg = await getSettings(ctx, orderingSettings, { brandId, locationId: locationId ?? undefined });
  let model: WaitModel = { baseMinutes: cfg.waitBaseMinutes, perOrderMinutes: cfg.waitPerOrderMinutes };
  if (cfg.waitFrom === 'learned') model = (await learnedWait(ctx.db, ctx.tenantId, brandId)) ?? model;
  const waiting = await ordersWaiting(ctx, brandId);
  return { waiting, minutes: estimateMinutes(model, waiting) };
}

/** The numbers a brand learned, or null before it has enough orders. */
export async function learnedWait(db: Db, tenantId: string, brandId: string): Promise<(WaitModel & { samples: number }) | null> {
  const row = await db.query.waitModels.findFirst({ where: and(eq(waitModels.tenantId, tenantId), eq(waitModels.brandId, brandId)) });
  return row ? { baseMinutes: row.baseTenths / 10, perOrderMinutes: row.perOrderTenths / 10, samples: row.samples } : null;
}

/**
 * Scheduled job: for every brand with recent orders, learn the two numbers from the last four weeks of finished real
 * (not test) orders without a collection time, once a day. The schedule runs it in the small hours (London), when no truck is trading; Run now
 * in the Console runs it whenever. Returns how many brands were updated.
 */
export async function learnWaitTimes(db: Db, manual: boolean, now = Date.now()): Promise<number | void> {
  if (!manual && londonHour(now) !== 3) return;
  const since = new Date(now - LEARN_DAYS * 86_400_000);
  const recent = await db
    .selectDistinct({ tenantId: orders.tenantId, brandId: orders.brandId })
    .from(orders)
    .where(and(gte(orders.placedAt, since), eq(orders.test, false)));
  let updated = 0;
  for (const { tenantId, brandId } of recent) {
    const existing = await db.query.waitModels.findFirst({ where: and(eq(waitModels.tenantId, tenantId), eq(waitModels.brandId, brandId)) });
    if (existing && now - existing.updatedAt.getTime() < RELEARN_AFTER_MS) continue;
    const statuses = await db.select({ id: orderStatuses.id, sort: orderStatuses.sort, closed: orderStatuses.closed }).from(orderStatuses).where(eq(orderStatuses.tenantId, tenantId));
    const made = madeStatusIds(statuses);
    const placed = await db
      .select({ id: orders.id, placedAt: orders.placedAt })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.brandId, brandId), eq(orders.test, false), isNull(orders.collectAt), inArray(orders.paymentState, [...PLACED, 'refunded', 'payment_cancelled'] as never[]), gte(orders.placedAt, since), lt(orders.placedAt, new Date(now))));
    if (!placed.length) continue;
    const readyAt = new Map<string, number>();
    const ids = placed.map((o) => o.id);
    // D1 limits bound parameters, so read the status changes in chunks.
    for (let i = 0; i < ids.length; i += 90) {
      const events = await db
        .select({ orderId: orderEvents.orderId, data: orderEvents.data, at: orderEvents.at })
        .from(orderEvents)
        .where(and(eq(orderEvents.tenantId, tenantId), eq(orderEvents.kind, 'status_changed'), inArray(orderEvents.orderId, ids.slice(i, i + 90))));
      for (const e of events) {
        const to = (e.data as { to?: string } | null)?.to;
        if (!to || !made.has(to)) continue;
        const at = e.at.getTime();
        const seen = readyAt.get(e.orderId);
        if (seen === undefined || at < seen) readyAt.set(e.orderId, at);
      }
    }
    const finished: MadeOrder[] = placed.flatMap((o) => (o.placedAt && readyAt.has(o.id) ? [{ placedAt: o.placedAt.getTime(), readyAt: readyAt.get(o.id)! }] : []));
    const samples = samplesFrom(finished);
    const model = fitWait(samples);
    if (!model) continue;
    const values = { baseTenths: Math.round(model.baseMinutes * 10), perOrderTenths: Math.round(model.perOrderMinutes * 10), samples: samples.length, updatedAt: new Date(now) };
    await db.insert(waitModels).values({ tenantId, brandId, ...values }).onConflictDoUpdate({ target: [waitModels.tenantId, waitModels.brandId], set: values });
    updated++;
  }
  return updated;
}

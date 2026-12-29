import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, ne } from 'drizzle-orm';
import { insertParts } from '~/server/chunks';
import { orders, sessionEvents, tradingSessions, type SessionEventKind } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError } from '~/server/errors';
import { businessDate } from '~/server/time';
import { takeBookedStock } from '~/modules/inventory/service';
import { notifyTruck } from '~/modules/live/notify';
import { getLocation } from '~/modules/tenancy/service';
import { businessToday, dayStartsAt, getOverrides, getSettings, saveOverrides } from '~/modules/settings/service';
import { tenants } from '~/db/schema';
import { ctxForTenant } from '~/server/context';
import { orderingSettings } from '~/modules/settings/groups';

export type TradingSession = typeof tradingSessions.$inferSelect;

/** What a kiosk shows. `open` with no session means the first order will open one (nothing is ever blocked). */
export interface OrderingState {
  state: 'open' | 'paused' | 'closed';
  session: TradingSession | null;
  pausedUntil: Date | null;
}

const LIVE = ['open', 'paused'] as const;

async function logEvent(ctx: Ctx, sessionId: string, kind: SessionEventKind) {
  await ctx.db.insert(sessionEvents).values({ tenantId: ctx.tenantId, sessionId, kind, userId: ctx.user?.id ?? null, at: new Date() });
}

async function announce(ctx: Ctx, brandId: string) {
  await notifyTruck(ctx.tenantId, { type: 'ordering.changed', brandId });
}

/** The brand's open or paused session. A pause whose time is up is ended here, so nobody has to press Resume. */
export async function currentSession(ctx: Ctx, brandId: string, now = new Date()): Promise<TradingSession | null> {
  const [session] = await ctx.db
    .select()
    .from(tradingSessions)
    .where(and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.brandId, brandId), inArray(tradingSessions.state, [...LIVE])))
    .orderBy(desc(tradingSessions.openedAt))
    .limit(1);
  if (session?.state === 'paused' && session.pausedUntil && session.pausedUntil <= now) {
    const [resumed] = await ctx.db
      .update(tradingSessions)
      .set({ state: 'open', pausedUntil: null })
      .where(and(eq(tradingSessions.id, session.id), eq(tradingSessions.state, 'paused')))
      .returning();
    if (resumed) {
      await logEvent(ctx, session.id, 'resumed');
      return resumed;
    }
  }
  return session ?? null;
}

async function lastSession(ctx: Ctx, brandId: string): Promise<TradingSession | null> {
  const [s] = await ctx.db
    .select()
    .from(tradingSessions)
    .where(and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.brandId, brandId)))
    .orderBy(desc(tradingSessions.openedAt))
    .limit(1);
  return s ?? null;
}

/**
 * Open, paused or closed for new orders. Closed only when staff pressed Close today; any other time the kiosk
 * takes orders (trucks put the tablet out when they're ready), and the first order opens a session.
 */
export async function orderingState(ctx: Ctx, brandId: string, now = new Date()): Promise<OrderingState> {
  const session = await currentSession(ctx, brandId, now);
  if (session) return { state: session.state === 'paused' ? 'paused' : 'open', session, pausedUntil: session.pausedUntil };
  const last = await lastSession(ctx, brandId);
  const closedToday = last?.state === 'closed' && last.businessDate === (await businessToday(ctx, now)) && last.closedBy !== null;
  return { state: closedToday ? 'closed' : 'open', session: null, pausedUntil: null };
}

/** The location the brand last traded at: pre-filled when opening, used when a session opens itself. */
export async function lastLocationId(ctx: Ctx, brandId: string): Promise<string | null> {
  return (await lastSession(ctx, brandId))?.locationId ?? null;
}

/** KDS "Open ordering", with the cash float in the till. Re-opening after Close starts a new session. */
export async function openSession(ctx: Ctx, brandId: string, locationId: string | null, auto = false, floatPence = 0): Promise<TradingSession> {
  if (await currentSession(ctx, brandId)) throw new AppError('Ordering is already open.', 'conflict');
  if (locationId) await getLocation(ctx, locationId);
  const [session] = await ctx.db
    .insert(tradingSessions)
    .values({
      tenantId: ctx.tenantId,
      brandId,
      locationId,
      // The session owns its business day (#50, A4): its orders take this date and one run of numbers, even past midnight.
      businessDate: await businessToday(ctx),
      openedAt: new Date(),
      openedBy: auto ? null : (ctx.user?.id ?? null),
      openingFloatPence: floatPence,
    })
    .returning()
    .catch((e: unknown) => {
      // Another request opened it a moment ago (the one-live-session index, #48 A9).
      if (String((e as { cause?: unknown })?.cause ?? e).includes('UNIQUE constraint failed: trading_sessions')) throw new AppError('Ordering is already open.', 'conflict');
      throw e;
    });
  // Orders booked for today before anyone opened (#58) join this session, so the cash-up counts them.
  const booked = await ctx.db
    .update(orders)
    .set({ sessionId: session!.id })
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.brandId, brandId), isNull(orders.sessionId), isNotNull(orders.collectAt), eq(orders.businessDate, session!.businessDate)))
    .returning({ id: orders.id, stockUsed: orders.stockUsed, paymentState: orders.paymentState });
  await takeBookedStock(ctx, brandId, booked.filter((o) => o.paymentState !== 'voided' && o.paymentState !== 'expired' && o.paymentState !== 'open'));
  // One booked in an earlier shift today and still to be paid for: the money comes in now, so it's in this cash-up.
  await ctx.db
    .update(orders)
    .set({ sessionId: session!.id })
    .where(
      and(
        eq(orders.tenantId, ctx.tenantId),
        eq(orders.brandId, brandId),
        eq(orders.businessDate, session!.businessDate),
        eq(orders.paymentState, 'awaiting_payment'),
        gt(orders.collectAt, new Date(Date.now() - 3_600_000)),
      ),
    );
  await logEvent(ctx, session!.id, auto ? 'auto_opened' : 'opened');
  await announce(ctx, brandId);
  return session!;
}

/** For a new order: the open session, opening one at the last location if needed. Refused while paused or closed. */
/**
 * The session a new order goes in. Paused or closed refuses new orders, except a kiosk finishing the customer who
 * was mid-order when staff paused or closed (D42): they never lose their basket at the till.
 */
export async function sessionForOrder(ctx: Ctx, brandId: string, opts: { finishing?: boolean } = {}): Promise<TradingSession> {
  const state = await orderingState(ctx, brandId);
  if (opts.finishing && state.state !== 'open') {
    if (state.session) return state.session;
    const last = await recentSession(ctx, brandId);
    if (last) return last;
  }
  if (state.state === 'paused') throw new AppError('We are catching up with orders. Please try again in a few minutes.', 'conflict');
  if (state.state === 'closed') throw new AppError('Sorry, we are not taking orders right now.', 'conflict');
  if (state.session) return state.session;
  try {
    return await openSession(ctx, brandId, await lastLocationId(ctx, brandId), true);
  } catch (e) {
    // Two kiosks raced to open it: use the one that won.
    const now = await currentSession(ctx, brandId);
    if (now) return now;
    throw e;
  }
}

/**
 * The live session for Pause or Close. If nobody pressed Open today (the tablet just went out), open one at the
 * last location first, so staff can always pause or close.
 */
async function requireLive(ctx: Ctx, brandId: string): Promise<TradingSession> {
  const session = await currentSession(ctx, brandId);
  if (session) return session;
  if ((await orderingState(ctx, brandId)).state === 'closed') throw new AppError('Ordering is already closed.', 'conflict');
  return openSession(ctx, brandId, await lastLocationId(ctx, brandId), true);
}

/** KDS "Pause": no new orders for `minutes` (or until resumed), with the pause message on the kiosk. */
export async function pauseOrdering(ctx: Ctx, brandId: string, minutes: number | null) {
  const session = await requireLive(ctx, brandId);
  const pausedUntil = minutes ? new Date(Date.now() + minutes * 60_000) : null;
  await ctx.db.update(tradingSessions).set({ state: 'paused', pausedUntil }).where(eq(tradingSessions.id, session.id));
  await logEvent(ctx, session.id, 'paused');
  await announce(ctx, brandId);
}

export async function resumeOrdering(ctx: Ctx, brandId: string) {
  const session = await requireLive(ctx, brandId);
  if (session.state !== 'paused') return;
  await ctx.db.update(tradingSessions).set({ state: 'open', pausedUntil: null }).where(eq(tradingSessions.id, session.id));
  await logEvent(ctx, session.id, 'resumed');
  await announce(ctx, brandId);
}

/** KDS "Close ordering": kiosks show closed; open orders can still be finished. */
export async function closeSession(ctx: Ctx, brandId: string, countedCashPence: number | null = null): Promise<TradingSession> {
  const session = await requireLive(ctx, brandId);
  const [closed] = await ctx.db
    .update(tradingSessions)
    .set({ state: 'closed', pausedUntil: null, closedAt: new Date(), closedBy: ctx.user?.id ?? 'unknown', countedCashPence })
    .where(eq(tradingSessions.id, session.id))
    .returning();
  await logEvent(ctx, session.id, 'closed');
  await announce(ctx, brandId);
  return closed!;
}

/**
 * Cron: close sessions left open from an earlier business day (closedBy null = closed by the system). Each business's
 * day turns at its own "Business day starts at" (#50, A4), so a shift past midnight isn't cut in two.
 */
export async function closeStaleSessions(db: Db, now = new Date()): Promise<number> {
  const open = await db.selectDistinct({ tenantId: tradingSessions.tenantId }).from(tradingSessions).where(ne(tradingSessions.state, 'closed'));
  const stale: { id: string; tenantId: string }[] = [];
  for (const { tenantId } of open) {
    const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
    if (!tenant) continue;
    const today = businessDate(now, await dayStartsAt(ctxForTenant(db, tenant)));
    stale.push(
      ...(await db
        .update(tradingSessions)
        .set({ state: 'closed', pausedUntil: null, closedAt: new Date() })
        .where(and(eq(tradingSessions.tenantId, tenantId), ne(tradingSessions.state, 'closed'), lt(tradingSessions.businessDate, today)))
        .returning({ id: tradingSessions.id, tenantId: tradingSessions.tenantId })),
    );
  }
  // In parts: many businesses' sessions would pass D1's limit of values in one statement (#48, A2).
  for (const part of insertParts(stale.map((s) => ({ tenantId: s.tenantId, sessionId: s.id, kind: 'auto_closed' as const, at: new Date() })))) {
    await db.insert(sessionEvents).values(part);
  }
  return stale.length;
}

export async function getSession(ctx: Ctx, id: string): Promise<TradingSession | null> {
  return (await ctx.db.query.tradingSessions.findFirst({ where: and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.id, id)) })) ?? null;
}

/**
 * The session the KDS's Recent orders shows: the one trading now, else the last one, until the next opens
 * (complaints just after close, the cash-up). Older orders are in Admin → Orders.
 */
export async function recentSession(ctx: Ctx, brandId: string): Promise<TradingSession | null> {
  const live = await currentSession(ctx, brandId);
  if (live) return live;
  const [last] = await ctx.db
    .select()
    .from(tradingSessions)
    .where(and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.brandId, brandId)))
    .orderBy(desc(tradingSessions.openedAt))
    .limit(1);
  return last ?? null;
}

/** Busy now (the busy message shows on the kiosk), where the brand is trading. */
export async function isBusy(ctx: Ctx, brandId: string): Promise<boolean> {
  const locationId = (await currentSession(ctx, brandId))?.locationId;
  return (await getSettings(ctx, orderingSettings, { brandId, locationId })).busyStatus === 'busy';
}

/**
 * The busy switch (KDS and the admin's Today, #8): on shows the busy message on the kiosk; off goes back to normal.
 * Saved business-wide, and a busy level set for the current location is cleared so the switch always wins there.
 */
export async function setBusy(ctx: Ctx, brandId: string, busy: boolean) {
  const busyStatus = busy ? 'busy' : 'normal';
  const account = await getOverrides(ctx, orderingSettings, 'account', ctx.tenantId);
  await saveOverrides(ctx, orderingSettings, 'account', ctx.tenantId, { ...account, busyStatus });
  const locationId = (await currentSession(ctx, brandId))?.locationId;
  if (locationId) {
    const here = await getOverrides(ctx, orderingSettings, 'location', locationId);
    if ('busyStatus' in here) {
      const { busyStatus: _, ...rest } = here;
      await saveOverrides(ctx, orderingSettings, 'location', locationId, rest);
    }
  }
  await announce(ctx, brandId);
}


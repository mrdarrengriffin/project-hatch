import { and, count, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { devices, notifications, tradingSessions, users, type DeviceKind } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { chunk } from '~/server/chunks';
import { notifyTruck, watchTruck } from '~/modules/live/notify';
import { isOnline, kioskState, printerState, terminalState, type DeviceState } from '~/modules/devices/health';
import { listDevices, listKiosks, touchDevice, type Device } from '~/modules/devices/service';
import { listTerminals } from '~/modules/payments/terminals';
import { currentSession, type TradingSession } from '~/modules/sessions/service';
import { paymentSettings } from '~/modules/settings/groups';
import { getSettings } from '~/modules/settings/service';
import { currentBrand } from '~/modules/tenancy/service';
import { KEEP_NOTIFICATIONS_DAYS, REPEAT_WITHIN_MS, SETTLE_MS, troubleFrom, type EndReason, type Trouble } from './rules';

export type Notification = typeof notifications.$inferSelect;

/**
 * Compare every device with what's already noted, and note what started and what's over (#45, D80). Runs in the truck's
 * Durable Object, one at a time: at once when a device or ordering changes, and every 30 seconds while ordering is open,
 * which is what notices a device that has gone silent. Only a live session counts: before ordering opens and after it
 * closes, devices being off is normal.
 */
export async function checkDevices(ctx: Ctx, now = new Date()): Promise<{ trading: boolean; changed: boolean; brandId: string }> {
  const brand = await currentBrand(ctx);
  const [session, open] = await Promise.all([
    currentSession(ctx, brand.id, now),
    ctx.db.select().from(notifications).where(and(eq(notifications.tenantId, ctx.tenantId), eq(notifications.brandId, brand.id), isNull(notifications.endedAt))),
  ]);
  if (!session) {
    await end(ctx, open, 'closed', now);
    return { trading: false, changed: open.length > 0, brandId: brand.id };
  }

  const found = await troubles(ctx, brand.id, session, now);
  let changed = false;
  for (const n of open) {
    const d = found.get(n.deviceId);
    if (d?.trouble?.kind === n.kind) continue;
    changed = true;
    await end(ctx, [n], !d ? 'removed' : d.trouble ? 'changed' : d.state.level === 'off' ? 'off' : 'fixed', now);
  }
  const noted = new Set(open.map((n) => `${n.deviceId} ${n.kind}`));
  for (const { device, trouble } of found.values()) {
    if (!trouble || noted.has(`${device.id} ${trouble.kind}`)) continue;
    changed = true;
    await start(ctx, brand.id, device, trouble, session, now);
  }
  return { trading: true, changed, brandId: brand.id };
}

interface Found {
  device: Device;
  state: DeviceState;
  trouble: Trouble | null;
}

/** Every device the brand uses, with what's wrong with it, if anything. */
async function troubles(ctx: Ctx, brandId: string, session: TradingSession, now: Date): Promise<Map<string, Found>> {
  const [kiosks, printers, screens, terminals, pay] = await Promise.all([
    listKiosks(ctx, brandId),
    listDevices(ctx, brandId, 'printer'),
    listDevices(ctx, brandId, 'kds'),
    listTerminals(ctx),
    getSettings(ctx, paymentSettings, { brandId, locationId: session.locationId }),
  ]);
  const o = { trading: true, now: now.getTime() };
  const settling = now.getTime() - session.openedAt.getTime() < SETTLE_MS;
  const usedToday = (d: Device) => !!d.lastSeenAt && d.lastSeenAt >= session.openedAt;
  const found = new Map<string, Found>();
  const add = (device: Device, state: DeviceState, detail?: (t: Trouble) => string) => {
    const t = troubleFrom(state);
    found.set(device.id, { device, state, trouble: t && { ...t, advice: detail ? detail(t) : t.advice } });
  };
  for (const k of kiosks) {
    if (settling && !isOnline(k, o.now) && !usedToday(k)) continue;
    add(k, kioskState(k, o), (t) => (t.level === 'bad' ? `It can’t take orders. ${t.advice}` : t.advice));
  }
  for (const p of printers) {
    if (settling && !isOnline(p, o.now) && !usedToday(p)) continue;
    add(p, printerState(p, o));
  }
  const kioskName = new Map(kiosks.filter((k) => k.status === 'active').map((k) => [k.id, k.name]));
  for (const t of terminals) {
    if (t.status !== 'active') continue;
    const kiosk = t.kioskId && kioskName.get(t.kioskId);
    add(t, terminalState(t), (x) => (x.level === 'bad' && kiosk ? `${kiosk} ${pay.cashAccepted ? 'is cash only' : 'can’t take payments'}. ${x.advice}` : x.advice));
  }
  // A kitchen display counts only once it's been used this session: a spare one in a drawer isn't a problem,
  // nor is closing one opened from the admin (D84).
  for (const s of screens)
    if (usedToday(s) && !(s.info?.fromAdmin && !isOnline(s, o.now))) add(s, s.status === 'offline' ? { level: 'off', text: 'Taken offline' } : isOnline(s, o.now) ? { level: 'ok', text: 'Online' } : { level: 'warn', text: 'Not responding' });
  return found;
}

async function end(ctx: Ctx, rows: Notification[], reason: EndReason, now: Date) {
  for (const part of chunk(rows))
    await ctx.db
      .update(notifications)
      .set({ endedAt: now, endReason: reason })
      .where(and(eq(notifications.tenantId, ctx.tenantId), inArray(notifications.id, part.map((n) => n.id))));
}

async function start(ctx: Ctx, brandId: string, d: Device, t: Trouble, session: TradingSession, now: Date) {
  // The same thing again within a few minutes carries on in its row, so a card machine dropping in and out is one line.
  const [last] = await ctx.db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.tenantId, ctx.tenantId),
        eq(notifications.deviceId, d.id),
        eq(notifications.kind, t.kind),
        inArray(notifications.endReason, ['fixed', 'changed']),
        gt(notifications.endedAt, new Date(now.getTime() - REPEAT_WITHIN_MS)),
      ),
    )
    .orderBy(desc(notifications.endedAt))
    .limit(1);
  if (last) {
    await ctx.db
      .update(notifications)
      .set({ endedAt: null, endReason: null, times: last.times + 1, what: t.what, detail: t.advice, kdsSeenAt: null, kdsClearedAt: null })
      .where(and(eq(notifications.tenantId, ctx.tenantId), eq(notifications.id, last.id)));
    return;
  }
  // A silent device went quiet when it was last seen, not when that was noticed.
  const silent = /^(not responding|kiosk closed)$/.test(t.kind) && d.lastSeenAt && d.lastSeenAt > session.openedAt;
  await ctx.db
    .insert(notifications)
    .values({ tenantId: ctx.tenantId, brandId, deviceId: d.id, deviceKind: d.kind, deviceName: d.name, kind: t.kind, level: t.level, what: t.what, detail: t.advice, startedAt: silent ? d.lastSeenAt! : now })
    .onConflictDoNothing();
}

/** Kitchen displays with a live connection are on, even when nothing has made them ask for anything. */
export async function screensAlive(ctx: Ctx, deviceIds: string[]): Promise<void> {
  if (!deviceIds.length) return;
  const rows = await ctx.db.select().from(devices).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'kds'), inArray(devices.id, deviceIds.slice(0, 50))));
  for (const d of rows) await touchDevice(ctx.db, d);
}

// ---------- The kitchen display ----------

/** What the kitchen display's shade lists: what's wrong now, and what happened this session and hasn't been cleared. */
export async function kitchenAlerts(ctx: Ctx, brandId: string, since: Date): Promise<Notification[]> {
  return ctx.db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.tenantId, ctx.tenantId),
        eq(notifications.brandId, brandId),
        or(isNull(notifications.endedAt), and(gt(notifications.endedAt, since), isNull(notifications.kdsClearedAt))),
      ),
    )
    .orderBy(desc(notifications.startedAt))
    .limit(30);
}

/** Someone opened the notifications on a kitchen display: seen on all of them. */
export async function markKitchenSeen(ctx: Ctx, brandId: string): Promise<void> {
  const seen = await ctx.db
    .update(notifications)
    .set({ kdsSeenAt: new Date() })
    .where(and(eq(notifications.tenantId, ctx.tenantId), eq(notifications.brandId, brandId), isNull(notifications.kdsSeenAt)))
    .returning({ id: notifications.id });
  if (seen.length) await notifyTruck(ctx.tenantId, { type: 'alerts.changed', brandId });
}

/** Take what's over off the kitchen displays. The admin's log keeps it. */
export async function clearKitchen(ctx: Ctx, brandId: string): Promise<void> {
  await ctx.db
    .update(notifications)
    .set({ kdsClearedAt: new Date() })
    .where(and(eq(notifications.tenantId, ctx.tenantId), eq(notifications.brandId, brandId), sql`${notifications.endedAt} is not null`, isNull(notifications.kdsClearedAt)));
  await notifyTruck(ctx.tenantId, { type: 'alerts.changed', brandId });
}

// ---------- The admin ----------

export async function listNotifications(ctx: Ctx, kind?: DeviceKind): Promise<Notification[]> {
  return ctx.db
    .select()
    .from(notifications)
    .where(and(eq(notifications.tenantId, ctx.tenantId), kind ? eq(notifications.deviceKind, kind) : undefined))
    .orderBy(desc(notifications.startedAt))
    .limit(200);
}

/** When this person last marked them as read; anything newer is unread. */
export async function readUpTo(ctx: Ctx): Promise<Date> {
  if (!ctx.user) return new Date(0);
  const [u] = await ctx.db.select({ at: users.notificationsSeenAt }).from(users).where(eq(users.id, ctx.user.id));
  return u?.at ?? new Date(0);
}

export async function unreadCount(ctx: Ctx): Promise<number> {
  if (!ctx.user) return 0;
  const [r] = await ctx.db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.tenantId, ctx.tenantId), sql`${notifications.createdAt} > coalesce((select notifications_seen_at from users where id = ${ctx.user.id}), 0)`));
  return r!.n;
}

export async function markRead(ctx: Ctx): Promise<void> {
  if (ctx.user) await ctx.db.update(users).set({ notificationsSeenAt: new Date() }).where(eq(users.id, ctx.user.id));
}

// ---------- Scheduled jobs ----------

/** Cron: make sure every truck that's trading is being checked, in case its 30-second check ever stopped. */
export async function watchTradingTrucks(db: Db): Promise<number> {
  const rows = await db.selectDistinct({ tenantId: tradingSessions.tenantId }).from(tradingSessions).where(ne(tradingSessions.state, 'closed'));
  for (const { tenantId } of rows) await watchTruck(tenantId);
  return rows.length;
}

export async function purgeOldNotifications(db: Db, now = Date.now()): Promise<number> {
  const gone = await db
    .delete(notifications)
    .where(lt(notifications.createdAt, new Date(now - KEEP_NOTIFICATIONS_DAYS * 86_400_000)))
    .returning({ id: notifications.id });
  return gone.length;
}

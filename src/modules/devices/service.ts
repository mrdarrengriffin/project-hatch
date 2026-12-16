import { and, asc, count, eq, gt, inArray, lt, or } from 'drizzle-orm';
import { devices, printJobs, type DeviceKind, type DeviceStatus } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { notifyTruck } from '~/modules/live/notify';

export type Device = typeof devices.$inferSelect;

/** The tablet's key lives in this httpOnly cookie; the server keeps only its hash. */
export const DEVICE_COOKIE = 'hatch-device';
/** A join request waits this long for staff to accept it on the KDS. */
export const PENDING_TTL_MS = 30 * 60_000;
/** At most this many tablets can be waiting at once per business, so nobody can flood the KDS. */
export const MAX_PENDING = 5;
/** A kiosk counts as online when it was seen this recently (it checks in every 30 seconds). */
export const ONLINE_WITHIN_MS = 90_000;

const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hashDeviceToken(token: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function matchCode(): string {
  return String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10_000).padStart(4, '0');
}

async function announce(ctx: Ctx, brandId: string | null) {
  await notifyTruck(ctx.tenantId, { type: 'device.changed', brandId });
}

export function isOnline(d: Pick<Device, 'lastSeenAt'>, now = Date.now()): boolean {
  return !!d.lastSeenAt && now - d.lastSeenAt.getTime() < ONLINE_WITHIN_MS;
}

/** The device a tablet's cookie belongs to, if any. */
export async function deviceByToken(db: Db, tenantId: string, token: string | undefined): Promise<Device | null> {
  if (!token || token.length > 100) return null;
  const tokenHash = await hashDeviceToken(token);
  return (await db.query.devices.findFirst({ where: and(eq(devices.tenantId, tenantId), eq(devices.tokenHash, tokenHash)) })) ?? null;
}

/**
 * A new tablet asks to become a kiosk. Returns the device (pending) and its key, which the caller puts in the
 * tablet's cookie. Staff accept it on the KDS.
 */
export async function requestKiosk(ctx: Ctx, name: string): Promise<{ device: Device; token: string }> {
  const [waiting] = await ctx.db
    .select({ n: count() })
    .from(devices)
    .where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.status, 'pending'), gt(devices.createdAt, new Date(Date.now() - PENDING_TTL_MS))));
  if (waiting!.n >= MAX_PENDING) throw new AppError('Too many kiosks are waiting to be accepted. Please ask staff to accept or reject them first.', 'conflict');
  const token = newToken();
  const [device] = await ctx.db
    .insert(devices)
    .values({ tenantId: ctx.tenantId, kind: 'kiosk', name, status: 'pending', pairingCode: matchCode(), tokenHash: await hashDeviceToken(token), lastSeenAt: new Date() })
    .returning();
  await announce(ctx, null);
  return { device: device!, token };
}

/** Kiosks waiting to be accepted (any brand: the KDS that accepts one gives it its brand). */
export async function listPending(ctx: Ctx): Promise<Device[]> {
  return ctx.db
    .select()
    .from(devices)
    .where(
      and(
        eq(devices.tenantId, ctx.tenantId),
        eq(devices.status, 'pending'),
        // Kiosks and printers ask to join; a card machine waiting for its code is shown on its kiosk instead.
        inArray(devices.kind, ['kiosk', 'printer']),
        // Printers wait until staff act (they call in every few seconds); kiosk requests expire.
        or(eq(devices.kind, 'printer'), gt(devices.createdAt, new Date(Date.now() - PENDING_TTL_MS))),
      ),
    )
    .orderBy(asc(devices.createdAt));
}

export async function listKiosks(ctx: Ctx, brandId: string): Promise<Device[]> {
  return listDevices(ctx, brandId, 'kiosk');
}

export async function listDevices(ctx: Ctx, brandId: string, kind: DeviceKind): Promise<Device[]> {
  return ctx.db
    .select()
    .from(devices)
    .where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.brandId, brandId), eq(devices.kind, kind), inArray(devices.status, ['active', 'offline'])))
    .orderBy(asc(devices.name));
}

async function getDevice(ctx: Ctx, id: string): Promise<Device> {
  const d = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, id)) });
  if (!d) throw notFound('Device');
  return d;
}

/** Staff accept a waiting kiosk onto their brand: it starts taking orders straight away. */
export async function acceptDevice(ctx: Ctx, id: string, brandId: string) {
  const d = await getDevice(ctx, id);
  if (d.status !== 'pending') throw new AppError('That kiosk has already been dealt with.', 'conflict');
  if (d.kind === 'kiosk' && d.createdAt.getTime() < Date.now() - PENDING_TTL_MS) throw new AppError('That request has expired. Ask the kiosk to try again.', 'conflict');
  await ctx.db.update(devices).set({ status: 'active', brandId, pairingCode: null, pairedAt: new Date() }).where(eq(devices.id, id));
  await announce(ctx, brandId);
}

/** Staff say no to a request: the tablet shows it wasn't accepted and stops asking (cleared with old requests). */
export async function rejectDevice(ctx: Ctx, id: string) {
  const d = await getDevice(ctx, id);
  if (d.status !== 'pending') throw new AppError('That kiosk has already been dealt with.', 'conflict');
  await ctx.db.update(devices).set({ status: 'rejected', pairingCode: null }).where(eq(devices.id, id));
  await announce(ctx, null);
}

/** Remove a kiosk or printer: the tablet's key stops working and it is back at setup. */
export async function removeDevice(ctx: Ctx, id: string) {
  const d = await getDevice(ctx, id);
  // A printer's jobs go with it (its queue means nothing without it). A kiosk's card machine becomes a spare (D40).
  await ctx.db.batch([
    ctx.db.delete(printJobs).where(eq(printJobs.deviceId, id)),
    ctx.db.update(devices).set({ kioskId: null }).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kioskId, id))),
    ctx.db.delete(devices).where(eq(devices.id, id)),
  ]);
  await announce(ctx, d.brandId);
}

export async function setDeviceStatus(ctx: Ctx, id: string, status: Extract<DeviceStatus, 'active' | 'offline'>) {
  const d = await getDevice(ctx, id);
  if (d.status === 'pending' || d.status === 'rejected') throw new AppError('Accept the kiosk first.', 'conflict');
  await ctx.db.update(devices).set({ status }).where(eq(devices.id, id));
  await announce(ctx, d.brandId);
}

export async function renameDevice(ctx: Ctx, id: string, name: string) {
  const d = await getDevice(ctx, id);
  await ctx.db.update(devices).set({ name }).where(eq(devices.id, id));
  await announce(ctx, d.brandId);
}

/** The tablet checks in: keeps "last seen" current (at most one write a minute). */
export async function touchDevice(db: Db, d: Device) {
  if (d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 60_000) return;
  await db.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, d.id));
}

/** Cron: forget join requests nobody accepted, and rejected ones. */
export async function expirePendingDevices(db: Db): Promise<number> {
  const gone = await db
    .delete(devices)
    .where(and(eq(devices.kind, 'kiosk'), inArray(devices.status, ['pending', 'rejected']), lt(devices.createdAt, new Date(Date.now() - PENDING_TTL_MS))))
    .returning({ id: devices.id });
  return gone.length;
}

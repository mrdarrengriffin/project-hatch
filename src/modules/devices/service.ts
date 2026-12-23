import { and, asc, count, eq, gt, inArray, lt } from 'drizzle-orm';
import { devices, orders, printJobs, type DeviceKind, type DeviceStatus, type KioskReport } from '~/db/schema';
import type { AstroCookies } from 'astro';
import type { Ctx } from '~/server/context';
import { randomDigits } from '~/server/crypto';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { disconnectScreen, notifyTruck } from '~/modules/live/notify';
import { clearAttempts, countAttempt } from '~/server/auth/attempts';
import { isOnline, ONLINE_WITHIN_MS } from './health';
import { LOW_BATTERY } from '~/providers/payments/health';

export type Device = typeof devices.$inferSelect;

/** Devices paired by a code typed on the device itself. */
export type PairableKind = Extract<DeviceKind, 'kiosk' | 'kds'>;

/**
 * A device's key lives in an httpOnly cookie; the server keeps only its hash. A kiosk's and a kitchen display's are
 * kept apart, so one browser can be both (D84).
 */
const SCREEN_COOKIE: Record<PairableKind, string> = { kiosk: 'device-kiosk', kds: 'device-kds' };
/** The one cookie for either kind, from before D84: still read, so paired tablets stay paired. */
const OLD_COOKIE = 'hatch-device';
const TEN_YEARS = 10 * 365 * 24 * 3600;
type Cookies = Pick<AstroCookies, 'get' | 'set'>;
/** A pairing code works once, for this long (D43). */
export const PAIR_TTL_MS = 10 * 60_000;
/** Wrong codes allowed from one address in that time, so nobody can guess their way in. */
export const MAX_WRONG_CODES = 10;
/**
 * Wrong codes for the whole business in 10 minutes, from any address (#48): many addresses can't guess a 6-digit code
 * between them (300 in a million), and it takes thirty of them to hold up staff pairing a tablet (D75).
 */
export const MAX_WRONG_CODES_BUSINESS = 300;

const KIND_NAME: Record<PairableKind, string> = { kiosk: 'Kiosk', kds: 'Kitchen display' };

const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hashDeviceToken(token: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function announce(ctx: Ctx, brandId: string | null) {
  await notifyTruck(ctx.tenantId, { type: 'device.changed', brandId });
}

export { isOnline, ONLINE_WITHIN_MS } from './health';

/** The device a key belongs to, if any. */
async function deviceByToken(db: Db, tenantId: string, token: string | undefined): Promise<Device | null> {
  if (!token || token.length > 100) return null;
  const tokenHash = await hashDeviceToken(token);
  return (await db.query.devices.findFirst({ where: and(eq(devices.tenantId, tenantId), eq(devices.tokenHash, tokenHash)) })) ?? null;
}

/** The kiosk, or the kitchen display, this browser is (D84), if it's paired as one. */
export async function deviceFor(db: Db, tenantId: string, cookies: Cookies, kind: PairableKind): Promise<Device | null> {
  for (const name of [SCREEN_COOKIE[kind], OLD_COOKIE]) {
    const device = await deviceByToken(db, tenantId, cookies.get(name)?.value);
    if (device?.kind === kind) return device;
  }
  return null;
}

/** Give this browser its key. */
export function keepDeviceKey(cookies: Cookies, kind: PairableKind, token: string) {
  cookies.set(SCREEN_COOKIE[kind], token, { httpOnly: true, sameSite: 'lax', secure: !import.meta.env.DEV, path: '/', maxAge: TEN_YEARS });
}

/** "Kiosk 2": the first number not taken. */
async function nextName(ctx: Ctx, kind: PairableKind): Promise<string> {
  const names = await ctx.db.select({ name: devices.name }).from(devices).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, kind)));
  const taken = new Set(names.map((r) => r.name));
  let n = 1;
  while (taken.has(`${KIND_NAME[kind]} ${n}`)) n++;
  return `${KIND_NAME[kind]} ${n}`;
}

/**
 * Someone signed in opens a kiosk or kitchen display in this browser (D84): no code, since they may pair devices
 * anyway. The one it already has is used again; otherwise it becomes a new one, whose key the caller keeps.
 */
export async function openScreen(ctx: Ctx, kind: PairableKind, brandId: string, current: Device | null): Promise<{ device: Device; token: string | null }> {
  if (current) return { device: current, token: null };
  const token = newToken();
  const [device] = await ctx.db
    .insert(devices)
    .values({ tenantId: ctx.tenantId, brandId, kind, name: await nextName(ctx, kind), status: 'active', tokenHash: await hashDeviceToken(token), info: { fromAdmin: true }, pairedAt: new Date(), lastSeenAt: new Date() })
    .returning();
  await announce(ctx, brandId);
  return { device: device!, token };
}

/**
 * Staff start pairing a kiosk or KDS (D43): the new device must type the code shown, within 10 minutes. One code
 * per kind at a time: starting again replaces it. The device gets a name staff can change later.
 */
export async function startDevicePairing(ctx: Ctx, kind: PairableKind, brandId: string): Promise<Device> {
  await ctx.db.delete(devices).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, kind), eq(devices.status, 'pending')));
  const others = new Set((await listPairing(ctx)).map((p) => p.pairingCode));
  let code = randomDigits(6);
  while (others.has(code)) code = randomDigits(6);
  const [device] = await ctx.db
    .insert(devices)
    .values({ tenantId: ctx.tenantId, brandId, kind, name: await nextName(ctx, kind), status: 'pending', pairingCode: code })
    .returning();
  await announce(ctx, brandId);
  return device!;
}

/** Codes staff have opened that no device has used yet. */
export async function listPairing(ctx: Ctx): Promise<Device[]> {
  return ctx.db
    .select()
    .from(devices)
    .where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.status, 'pending'), inArray(devices.kind, ['kiosk', 'kds']), gt(devices.createdAt, new Date(Date.now() - PAIR_TTL_MS))))
    .orderBy(asc(devices.createdAt));
}

/**
 * A new tablet types the code staff were shown. Right: it becomes that kiosk or KDS and gets its key, which the caller
 * puts in its cookie. Wrong codes are counted per address (`caller`) and refused after too many.
 */
export async function pairWithCode(ctx: Ctx, code: string, caller: string): Promise<{ device: Device; token: string }> {
  const wrong = new AppError('That code didn’t work. Check it, or start pairing again: codes last 10 minutes.', 'invalid');
  // No code open: nothing to guess, so nothing to count. Strangers can't use up the tries before staff start (D75).
  if (!(await listPairing(ctx)).length) throw wrong;
  const subject = `pair:${ctx.tenantId}:${caller}`;
  const attempt = await countAttempt(
    ctx.db,
    [
      { subject, max: MAX_WRONG_CODES },
      { subject: `pair-all:${ctx.tenantId}`, max: MAX_WRONG_CODES_BUSINESS },
    ],
    PAIR_TTL_MS,
  );
  if (!attempt) throw new AppError('Too many wrong codes. Wait 10 minutes, then try again.', 'forbidden');
  const token = newToken();
  const [device] = await ctx.db
    .update(devices)
    .set({ status: 'active', pairingCode: null, tokenHash: await hashDeviceToken(token), pairedAt: new Date(), lastSeenAt: new Date() })
    .where(
      and(
        eq(devices.tenantId, ctx.tenantId),
        eq(devices.status, 'pending'),
        inArray(devices.kind, ['kiosk', 'kds']),
        eq(devices.pairingCode, code),
        gt(devices.createdAt, new Date(Date.now() - PAIR_TTL_MS)),
      ),
    )
    .returning();
  if (!device) throw wrong;
  await attempt.forgive();
  await clearAttempts(ctx.db, subject);
  await announce(ctx, device.brandId);
  return { device, token };
}

/** Printers that called in and wait for staff to accept them (they print their code; D33). */
export async function listPending(ctx: Ctx): Promise<Device[]> {
  return ctx.db
    .select()
    .from(devices)
    .where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.status, 'pending'), eq(devices.kind, 'printer')))
    .orderBy(asc(devices.createdAt));
}

export async function listKiosks(ctx: Ctx, brandId: string): Promise<Device[]> {
  return listDevices(ctx, brandId, 'kiosk');
}

/** Kiosks with a customer mid-order now: a pause or close takes effect there when they finish (D42). */
export async function kiosksMidOrder(ctx: Ctx, brandId: string): Promise<string[]> {
  return (await listKiosks(ctx, brandId)).filter((k) => k.status === 'active' && isOnline(k) && midOrder(k.info?.report)).map((k) => k.name);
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

/** Staff accept a printer that called in onto their brand: it starts printing straight away. */
export async function acceptDevice(ctx: Ctx, id: string, brandId: string) {
  const d = await getDevice(ctx, id);
  if (d.status !== 'pending' || d.kind !== 'printer') throw new AppError('That printer has already been dealt with.', 'conflict');
  await ctx.db.update(devices).set({ status: 'active', brandId, pairingCode: null, pairedAt: new Date() }).where(eq(devices.id, id));
  await announce(ctx, brandId);
}

/** Staff say no to a printer that called in: it stays refused and prints nothing. */
export async function rejectDevice(ctx: Ctx, id: string) {
  const d = await getDevice(ctx, id);
  if (d.status !== 'pending' || d.kind !== 'printer') throw new AppError('That printer has already been dealt with.', 'conflict');
  await ctx.db.update(devices).set({ status: 'rejected', pairingCode: null }).where(eq(devices.id, id));
  await announce(ctx, null);
}

/** Remove a device, or cancel a pairing code: a tablet's key stops working and it goes back to pairing. */
export async function removeDevice(ctx: Ctx, id: string) {
  const d = await getDevice(ctx, id);
  // A printer's jobs go with it (its queue means nothing without it). A kiosk's card machine becomes a spare (D40).
  await ctx.db.batch([
    ctx.db.delete(printJobs).where(eq(printJobs.deviceId, id)),
    ctx.db.update(devices).set({ kioskId: null }).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kioskId, id))),
    ctx.db.delete(devices).where(eq(devices.id, id)),
  ]);
  if (d.kind === 'kds') await disconnectScreen(ctx.tenantId, id);
  await announce(ctx, d.brandId);
}

export async function setDeviceStatus(ctx: Ctx, id: string, status: Extract<DeviceStatus, 'active' | 'offline'>) {
  const d = await getDevice(ctx, id);
  if (d.status === 'pending' || d.status === 'rejected') throw new AppError('Pair it first.', 'conflict');
  await ctx.db.update(devices).set({ status }).where(eq(devices.id, id));
  if (d.kind === 'kds' && status === 'offline') await disconnectScreen(ctx.tenantId, id);
  await announce(ctx, d.brandId);
}

export async function renameDevice(ctx: Ctx, id: string, name: string) {
  const d = await getDevice(ctx, id);
  await ctx.db.update(devices).set({ name }).where(eq(devices.id, id));
  await announce(ctx, d.brandId);
}

/**
 * How old "last seen" gets before a check-in writes it again. With check-ins every 30 s it's never more than a minute
 * old, so a working device can't pass for a silent one (`ONLINE_WITHIN_MS`).
 */
const SEEN_EVERY_MS = 45_000;

/** The tablet checks in: keeps "last seen" current. */
export async function touchDevice(db: Db, d: Device) {
  if (d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < SEEN_EVERY_MS) return;
  await db.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, d.id));
}

/** A customer is using the kiosk: something in the basket, or paying. A pause waits for them (D42). */
export const midOrder = (r?: KioskReport) => r?.view === 'ordering' || r?.view === 'paying';
const lowBattery = (r?: KioskReport) => !!r && r.battery !== null && r.battery <= LOW_BATTERY && r.charging === false;

/**
 * A kiosk checks in with its report (D41). Saved when something staff care about changed (screen, charging,
 * connection, errors, battery by 5%) or to keep "last seen" current; screens are told when it comes back after
 * going quiet or its battery goes low.
 */
export async function reportKiosk(ctx: Ctx, d: Device, report: KioskReport) {
  const before = d.info?.report;
  const changed =
    !before ||
    before.view !== report.view ||
    before.charging !== report.charging ||
    before.connection !== report.connection ||
    before.errors !== report.errors ||
    Math.abs((before.battery ?? -100) - (report.battery ?? -100)) >= 5;
  const stale = !d.lastSeenAt || Date.now() - d.lastSeenAt.getTime() >= SEEN_EVERY_MS;
  if (!changed && !stale) return;
  await ctx.db.update(devices).set({ info: { ...d.info, report }, lastSeenAt: new Date() }).where(eq(devices.id, d.id));
  if (lowBattery(before) !== lowBattery(report) || midOrder(before) !== midOrder(report) || !isOnline(d)) await announce(ctx, d.brandId);
}

/** The kiosk tab closed (it said goodbye): it shows as closed now instead of after the 90 s it would take. */
export async function kioskClosed(ctx: Ctx, d: Device) {
  const report = d.info?.report;
  if (!report) return;
  await ctx.db
    .update(devices)
    .set({ info: { ...d.info, report: { ...report, closedAt: new Date().toISOString() } }, lastSeenAt: new Date(Date.now() - ONLINE_WITHIN_MS) })
    .where(eq(devices.id, d.id));
  await announce(ctx, d.brandId);
}

/** Orders each kiosk took on a trading day, for Devices. */
export async function ordersByKiosk(ctx: Ctx, businessDate: string): Promise<Map<string, number>> {
  const rows = await ctx.db
    .select({ deviceId: orders.deviceId, n: count() })
    .from(orders)
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.businessDate, businessDate)))
    .groupBy(orders.deviceId);
  return new Map(rows.filter((r) => r.deviceId).map((r) => [r.deviceId!, r.n]));
}

/** Cron: forget pairing codes nobody used (and kiosk join requests from before D43). */
export async function expirePendingDevices(db: Db): Promise<number> {
  const gone = await db
    .delete(devices)
    .where(and(inArray(devices.kind, ['kiosk', 'kds']), inArray(devices.status, ['pending', 'rejected']), lt(devices.createdAt, new Date(Date.now() - PAIR_TTL_MS))))
    .returning({ id: devices.id });
  return gone.length;
}

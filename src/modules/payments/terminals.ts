import { and, eq, ne, sql } from 'drizzle-orm';
import { devices, tenants } from '~/db/schema';
import { ctxForTenant, type Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { paymentsMode } from '~/server/config';
import { createDeviceCode, getDevice, getDeviceCode, SquareError } from '~/providers/payments/square/api';
import { healthProblem, readHealth } from '~/providers/payments/square/device-health';
import { TEST_DEVICES } from '~/providers/payments/square/test-devices';
import type { SquareEnvironment } from '~/providers/payments/square/config';
import { notifyTruck } from '~/modules/live/notify';
import type { Device } from '~/modules/devices/service';
import { currentBrand } from '~/modules/tenancy/service';
import { activeEnvironment, squareAccess } from './connections';

/**
 * Card machines (D36, D40): Square Terminals, their own section in Devices. A business pairs as many as it has, then
 * assigns each to a kiosk (one per kiosk); a spare stays unassigned until it's swapped in. Live: Hatch asks Square for
 * a device code, staff sign the Terminal in with it ("Sign in with device code"), and Square tells us when it's
 * paired (webhook, or we check). Test mode: Square's simulated card machines.
 *
 * A card machine is a `devices` row: kind `terminal`, `kioskId` the kiosk it's assigned to (null: spare),
 * `info.environment` live or test, `info.paused` when staff paused card on it. While pairing, `status` is `pending`,
 * `pairingCode` the code to type, and `externalId` `code:<device code id>`; once paired, `externalId` is Square's
 * device id. A kiosk takes card only with an assigned, paired, unpaused card machine in the current Square mode.
 */

const CODE_PREFIX = 'code:';
const inMode = (environment: SquareEnvironment) => sql`json_extract(${devices.info}, '$.environment') = ${environment}`;

export type Terminal = Device;

async function announce(ctx: Ctx, brandId: string | null) {
  await notifyTruck(ctx.tenantId, { type: 'device.changed', brandId });
}

async function terminal(ctx: Ctx, id: string): Promise<Terminal> {
  const t = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, id), eq(devices.kind, 'terminal')) });
  if (!t) throw notFound('Card machine');
  return t;
}

/** Every card machine in the business's current Square mode (paired and pairing), oldest first. */
export async function listTerminals(ctx: Ctx): Promise<Terminal[]> {
  const environment = await activeEnvironment(ctx);
  const rows = await ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), inMode(environment)) });
  return rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

async function nextName(ctx: Ctx, environment: SquareEnvironment): Promise<string> {
  const rows = await ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), inMode(environment)) });
  return `Card machine ${rows.length + 1}`;
}

/**
 * Live: a device code for staff to type on a Square Terminal. It becomes a new card machine (a spare until it's
 * assigned). An earlier code nobody used is dropped.
 */
export async function startPairing(ctx: Ctx): Promise<{ id: string; code: string; pairBy: string | null }> {
  if ((await activeEnvironment(ctx)) === 'sandbox') throw new AppError('In test mode, add a test card machine instead.', 'conflict');
  const brand = await currentBrand(ctx);
  const { app, token, locationId } = await squareAccess(ctx, brand.id);
  await ctx.db.delete(devices).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.status, 'pending')));
  const name = await nextName(ctx, 'production');
  let dc;
  try {
    dc = await createDeviceCode(app, token, locationId, `Hatch · ${name}`, crypto.randomUUID());
  } catch (e) {
    throw new AppError(e instanceof SquareError ? `Square: ${e.message}` : 'Could not reach Square.', 'conflict');
  }
  const [row] = await ctx.db
    .insert(devices)
    .values({ tenantId: ctx.tenantId, brandId: brand.id, kind: 'terminal', name, status: 'pending', pairingCode: dc.code, externalId: CODE_PREFIX + dc.id, info: { environment: 'production', deviceCodeId: dc.id, pairBy: dc.pair_by } })
    .returning();
  await announce(ctx, brand.id);
  return { id: row!.id, code: dc.code, pairBy: dc.pair_by ?? null };
}

/** Square says the Terminal signed in with a code: the card machine is ready. Idempotent. */
async function paired(db: Db, t: Terminal, squareDeviceId: string) {
  if (t.status === 'active' && t.externalId === squareDeviceId) return;
  await db.update(devices).set({ status: 'active', externalId: squareDeviceId, pairingCode: null, pairedAt: new Date(), lastSeenAt: new Date() }).where(eq(devices.id, t.id));
}

/** While a code is showing, the screen checks in case Square's notification is slow. */
export async function checkPairing(ctx: Ctx, id: string): Promise<'paired' | 'waiting' | 'expired' | 'none'> {
  const t = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, id), eq(devices.kind, 'terminal')) });
  if (!t) return 'none';
  if (t.status === 'active') return 'paired';
  const codeId = t.info?.deviceCodeId;
  if (!codeId) return 'none';
  const { app, token } = await squareAccess(ctx, t.brandId!);
  const dc = await getDeviceCode(app, token, codeId);
  if (dc.status === 'PAIRED' && dc.device_id) {
    await paired(ctx.db, t, dc.device_id);
    await announce(ctx, t.brandId);
    return 'paired';
  }
  return dc.status === 'EXPIRED' ? 'expired' : 'waiting';
}

/** Webhook `device.code.paired` (platform route: finds the business from the code). */
export async function devicePaired(db: Db, deviceCodeId: string, squareDeviceId: string): Promise<{ tenantId: string; brandId: string | null } | null> {
  const t = await db.query.devices.findFirst({ where: and(eq(devices.kind, 'terminal'), eq(devices.externalId, CODE_PREFIX + deviceCodeId)) });
  if (!t) return null;
  await paired(db, t, squareDeviceId);
  return { tenantId: t.tenantId, brandId: t.brandId };
}

/** Test mode: add one of Square's simulated card machines (a spare until assigned). */
export async function addTestTerminal(ctx: Ctx, testDeviceId: string) {
  const test = TEST_DEVICES.find((d) => d.id === testDeviceId);
  if (!test) throw new AppError('Choose one of the test card machines.');
  const brand = await currentBrand(ctx);
  await squareAccess(ctx, brand.id).catch(() => {
    throw new AppError('Connect Square test mode first (Settings, Payments).', 'conflict');
  });
  await ctx.db.insert(devices).values({ tenantId: ctx.tenantId, brandId: brand.id, kind: 'terminal', name: test.name, status: 'active', externalId: test.id, pairedAt: new Date(), info: { environment: 'sandbox' } });
  await announce(ctx, brand.id);
}

/** Assign a card machine to a kiosk (or to none: a spare). A kiosk has one; the one it had becomes a spare. */
export async function assignTerminal(ctx: Ctx, id: string, kioskId: string | null) {
  const t = await terminal(ctx, id);
  if (t.status !== 'active') throw new AppError('Finish pairing this card machine first.', 'conflict');
  if (kioskId) {
    const k = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, kioskId), eq(devices.kind, 'kiosk')) });
    if (!k) throw notFound('Kiosk');
    await ctx.db
      .update(devices)
      .set({ kioskId: null })
      .where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.kioskId, kioskId), ne(devices.id, t.id), inMode(t.info?.environment ?? 'production')));
  }
  await ctx.db.update(devices).set({ kioskId }).where(eq(devices.id, t.id));
  await announce(ctx, t.brandId);
}

/** Staff pause or resume card on a card machine (being repaired) without unpairing it. */
export async function setTerminalPaused(ctx: Ctx, id: string, paused: boolean) {
  const t = await terminal(ctx, id);
  await ctx.db.update(devices).set({ info: { ...t.info, paused } }).where(eq(devices.id, t.id));
  await announce(ctx, t.brandId);
}

/** Whether a card machine can take a payment now: paired, not paused, and not reported offline by Square. */
export function canTakeCard(t: Terminal | undefined | null): boolean {
  return !!t && t.status === 'active' && !t.info?.paused && t.info?.health?.status !== 'offline';
}

/** The card machine a kiosk takes payments on right now (assigned, can take card, current Square mode). */
export async function activeTerminal(ctx: Ctx, kioskId: string): Promise<Terminal | null> {
  const environment = await activeEnvironment(ctx);
  const t = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.kioskId, kioskId), inMode(environment)) });
  return canTakeCard(t) ? t! : null;
}

/**
 * Ask Square how each live card machine is (battery, connection, online). Screens are told when something staff
 * would act on changes (it went offline or came back, battery low), not on every percent. Test machines are skipped:
 * Square's simulated devices have no health.
 */
export async function syncTerminalHealth(ctx: Ctx): Promise<number> {
  const rows = (await ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.status, 'active'), inMode('production')) })).filter((t) => t.externalId);
  let changed = 0;
  for (const t of rows) {
    try {
      const { app, token } = await squareAccess(ctx, t.brandId!);
      const health = readHealth(await getDevice(app, token, t.externalId!));
      const before = t.info?.health;
      await ctx.db.update(devices).set({ info: { ...t.info, health } }).where(eq(devices.id, t.id));
      if (before?.status !== health.status || healthProblem(before)?.text !== healthProblem(health)?.text) {
        changed++;
        await announce(ctx, t.brandId);
      }
    } catch (e) {
      console.warn('card machine health:', t.id, e instanceof Error ? e.message : e);
    }
  }
  return changed;
}

/** Cron: every business with a live card machine. */
export async function syncAllTerminalHealth(db: Db): Promise<number> {
  const due = await db.selectDistinct({ tenantId: devices.tenantId }).from(devices).where(and(eq(devices.kind, 'terminal'), eq(devices.status, 'active'), inMode('production')));
  let n = 0;
  for (const { tenantId } of due) {
    const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
    if (tenant) n += await syncTerminalHealth(ctxForTenant(db, tenant));
  }
  return n;
}

/**
 * Development stand-in: Hatch's own Approve / Decline simulator takes card payments, but only for a business with no
 * card machines at all. Once one is paired (or pairing), the real rules apply: no assigned card machine, no card.
 */
export async function cardSimulated(ctx: Ctx): Promise<boolean> {
  if (paymentsMode() !== 'simulated') return false;
  return !(await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal')) }));
}

/** Each kiosk's assigned card machine in the current mode. */
export async function terminalsByKiosk(ctx: Ctx): Promise<Map<string, Terminal>> {
  const rows = await listTerminals(ctx);
  return new Map(rows.filter((r) => r.kioskId).map((r) => [r.kioskId!, r]));
}

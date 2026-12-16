import { and, eq, sql } from 'drizzle-orm';
import { devices } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { createDeviceCode, getDeviceCode, SquareError } from '~/providers/payments/square/api';
import { TEST_DEVICES } from '~/providers/payments/square/test-devices';
import type { SquareEnvironment } from '~/providers/payments/square/config';
import { notifyTruck } from '~/modules/live/notify';
import type { Device } from '~/modules/devices/service';
import { activeEnvironment, squareAccess } from './connections';

/**
 * Card machines (D36): a Square Terminal paired to a kiosk. Live: Hatch asks Square for a device code, staff sign
 * the Terminal in with it ("Sign in with device code"), and Square tells us when it's paired (webhook, or we check).
 * Test mode: the kiosk uses one of Square's simulated card machines. A kiosk can keep one of each, so switching the
 * business's Square mode just works.
 *
 * A card machine is a `devices` row: kind `terminal`, `kioskId` its kiosk, `info.environment` live or test.
 * While pairing, `status` is `pending`, `pairingCode` the code to type, and `externalId` `code:<device code id>`;
 * once paired, `externalId` is Square's device id.
 */

const CODE_PREFIX = 'code:';

async function kiosk(ctx: Ctx, kioskId: string): Promise<Device> {
  const k = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, kioskId), eq(devices.kind, 'kiosk')) });
  if (!k?.brandId) throw notFound('Kiosk');
  return k;
}

/** The kiosk's card machine for an environment (paired or pairing), if any. */
async function terminalOf(ctx: Ctx, kioskId: string, environment: SquareEnvironment): Promise<Device | null> {
  return (
    (await ctx.db.query.devices.findFirst({
      where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.kioskId, kioskId), sql`json_extract(${devices.info}, '$.environment') = ${environment}`),
    })) ?? null
  );
}

async function announce(ctx: Ctx, brandId: string | null) {
  await notifyTruck(ctx.tenantId, { type: 'device.changed', brandId });
}

async function replace(ctx: Ctx, k: Device, environment: SquareEnvironment, values: Partial<typeof devices.$inferInsert>) {
  const old = await terminalOf(ctx, k.id, environment);
  if (old) await ctx.db.delete(devices).where(eq(devices.id, old.id));
  await ctx.db.insert(devices).values({ tenantId: ctx.tenantId, brandId: k.brandId, kind: 'terminal', name: '', kioskId: k.id, ...values });
  await announce(ctx, k.brandId);
}

/** Live: get a device code for staff to type on the Terminal. Replaces any earlier card machine for this kiosk. */
export async function startPairing(ctx: Ctx, kioskId: string): Promise<{ code: string; pairBy: string | null }> {
  const k = await kiosk(ctx, kioskId);
  if ((await activeEnvironment(ctx)) === 'sandbox') throw new AppError('In test mode, choose a test card machine instead.', 'conflict');
  const { app, token, locationId } = await squareAccess(ctx, k.brandId!);
  let dc;
  try {
    dc = await createDeviceCode(app, token, locationId, `Hatch · ${k.name}`, crypto.randomUUID());
  } catch (e) {
    throw new AppError(e instanceof SquareError ? `Square: ${e.message}` : 'Could not reach Square.', 'conflict');
  }
  await replace(ctx, k, 'production', {
    name: 'Square Terminal',
    status: 'pending',
    pairingCode: dc.code,
    externalId: CODE_PREFIX + dc.id,
    info: { environment: 'production', deviceCodeId: dc.id, pairBy: dc.pair_by },
  });
  return { code: dc.code, pairBy: dc.pair_by ?? null };
}

/** Square says the Terminal signed in with a code: the card machine is ready. Idempotent. */
async function paired(db: Db, terminal: Device, squareDeviceId: string) {
  if (terminal.status === 'active' && terminal.externalId === squareDeviceId) return;
  await db
    .update(devices)
    .set({ status: 'active', externalId: squareDeviceId, pairingCode: null, pairedAt: new Date(), lastSeenAt: new Date() })
    .where(eq(devices.id, terminal.id));
}

/** The KDS checks while the code is showing, in case Square's notification is slow. Returns whether it's paired. */
export async function checkPairing(ctx: Ctx, kioskId: string): Promise<'paired' | 'waiting' | 'expired' | 'none'> {
  const t = await terminalOf(ctx, kioskId, 'production');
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

/** Test mode: the kiosk uses one of Square's simulated card machines. */
export async function pairTestDevice(ctx: Ctx, kioskId: string, testDeviceId: string) {
  const k = await kiosk(ctx, kioskId);
  const test = TEST_DEVICES.find((d) => d.id === testDeviceId);
  if (!test) throw new AppError('Choose one of the test card machines.');
  await squareAccess(ctx, k.brandId!).catch(() => {
    throw new AppError('Connect Square test mode first (Admin → Settings → Square).', 'conflict');
  });
  await replace(ctx, k, 'sandbox', { name: test.name, status: 'active', externalId: test.id, pairedAt: new Date(), info: { environment: 'sandbox' } });
}

/** Unpair: Hatch stops sending this kiosk's payments to it. (On the Terminal itself, sign out in its settings.) */
export async function unpairTerminal(ctx: Ctx, kioskId: string) {
  const k = await kiosk(ctx, kioskId);
  const t = await terminalOf(ctx, k.id, await activeEnvironment(ctx));
  if (!t) return;
  await ctx.db.delete(devices).where(eq(devices.id, t.id));
  await announce(ctx, k.brandId);
}

/** The card machine a kiosk takes payments on right now (paired, not paused, in the business's Square mode). */
export async function activeTerminal(ctx: Ctx, kioskId: string): Promise<Device | null> {
  const t = await terminalOf(ctx, kioskId, await activeEnvironment(ctx));
  return t?.status === 'active' && !t.info?.paused ? t : null;
}

/** Staff pause or resume card on a kiosk (card machine being repaired) without unpairing it. */
export async function setCardPaused(ctx: Ctx, kioskId: string, paused: boolean) {
  const k = await kiosk(ctx, kioskId);
  const t = await terminalOf(ctx, k.id, await activeEnvironment(ctx));
  if (!t || t.status !== 'active') throw new AppError('This kiosk has no card machine paired.', 'conflict');
  await ctx.db.update(devices).set({ info: { ...t.info, paused } }).where(eq(devices.id, t.id));
  await announce(ctx, k.brandId);
}

/** Each kiosk's card machine in the current mode, for the KDS Devices panel. */
export async function terminalsByKiosk(ctx: Ctx): Promise<Map<string, Device>> {
  const environment = await activeEnvironment(ctx);
  const rows = await ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), sql`json_extract(${devices.info}, '$.environment') = ${environment}`) });
  return new Map(rows.filter((r) => r.kioskId).map((r) => [r.kioskId!, r]));
}

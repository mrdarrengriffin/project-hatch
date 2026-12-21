import { and, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { need, PAYMENT_PROVIDERS, paymentProvider } from '~/providers/payments';
import { devices, tenants } from '~/db/schema';
import { ctxForTenant, type Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { paymentsMode } from '~/server/config';
import { healthProblem } from '~/providers/payments/health';
import { ProviderError, type PaymentProvider, type ProviderEnvironment, type ProviderId } from '~/providers/payments/types';
import { notifyTruck } from '~/modules/live/notify';
import type { Device } from '~/modules/devices/service';
import { currentBrand } from '~/modules/tenancy/service';
import { activeEnvironment, listConnections, providerAccess } from './connections';
import { windowOffer, type WindowOffer } from './window';
import { log } from '~/server/log';

/**
 * Card machines (D36, D40, D49): their own section in Devices, each from one of the brand's card providers (today
 * Square Terminals). A business pairs as many as it has, then assigns each to a kiosk (one per kiosk); a spare stays
 * unassigned until it's swapped in. New ones come from the provider in use (Settings → Payments) and keep it. Live,
 * for a provider that pairs by code: Hatch asks it for a code, staff sign the machine in with it ("Sign in with device
 * code" on a Square Terminal), and the provider tells us when it's paired (webhook, or we check). Test mode: the
 * provider's simulated card machines. A standalone card machine (no link to Hatch) is just named, and is ready at once;
 * it has no test mode, so it shows in both modes.
 *
 * A card machine is a `devices` row: kind `terminal`, `kioskId` the kiosk it's assigned to (null: spare),
 * `info.provider` whose it is, `info.environment` live or test, `info.paused` when staff paused card on it. While
 * pairing, `status` is `pending`, `pairingCode` the code to type, and `externalId` `code:<code id>`; once paired,
 * `externalId` is the provider's device id. A kiosk takes card only with an assigned, paired, unpaused card machine in
 * the current mode.
 */

const CODE_PREFIX = 'code:';
/** Providers with no test mode (standalone card machines): their machines work in either mode. */
const EITHER_MODE = Object.values(PAYMENT_PROVIDERS).filter((p) => !p.capabilities.testMode).map((p) => p.id);
const inMode = (environment: ProviderEnvironment) =>
  or(sql`json_extract(${devices.info}, '$.environment') = ${environment}`, inArray(sql`json_extract(${devices.info}, '$.provider')`, EITHER_MODE))!;

export type Terminal = Device;

/** Whose card machine it is (machines paired before D49 are Square's). */
const providerOf = (t: Terminal) => t.info?.provider ?? 'square';

async function announce(ctx: Ctx, brandId: string | null) {
  await notifyTruck(ctx.tenantId, { type: 'device.changed', brandId });
}

async function terminal(ctx: Ctx, id: string): Promise<Terminal> {
  const t = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, id), eq(devices.kind, 'terminal')) });
  if (!t) throw notFound('Card machine');
  return t;
}

/** Every card machine in the business's current mode (paired and pairing), oldest first. */
export async function listTerminals(ctx: Ctx): Promise<Terminal[]> {
  const environment = await activeEnvironment(ctx);
  const rows = await ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), inMode(environment)) });
  return rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

async function nextName(ctx: Ctx, environment: ProviderEnvironment): Promise<string> {
  const rows = await ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), inMode(environment)) });
  return `Card machine ${rows.length + 1}`;
}

/** A provider card machines can be added from now, and how (Devices → Card machines). */
export interface CardMachineMake {
  id: ProviderId;
  name: string;
  /** `code`: Hatch shows a code to type on the machine (live); `test`: choose a simulated one (test mode); `name`: just add it. */
  how: 'code' | 'test' | 'name';
  testDevices: readonly { id: string; name: string }[];
}

/**
 * The providers new card machines can come from in the current mode (D49): each connected provider with card
 * machines, and those with no account (a standalone card machine). The one in use for card payments comes first.
 */
export async function cardMachineMakes(ctx: Ctx, inUse: PaymentProvider | null): Promise<CardMachineMake[]> {
  const environment = await activeEnvironment(ctx);
  const connected = new Set((await listConnections(ctx)).filter((c) => c.environment === environment && c.status === 'connected').map((c) => c.provider));
  const makes: CardMachineMake[] = [];
  for (const p of Object.values(PAYMENT_PROVIDERS)) {
    const m = p.capabilities.cardMachines;
    if (!m) continue;
    if (m.pairing === 'none') makes.push({ id: p.id, name: p.name, how: 'name', testDevices: [] });
    else if (connected.has(p.id)) {
      if (environment === 'sandbox') makes.push({ id: p.id, name: p.name, how: 'test', testDevices: p.testDevices });
      else if (m.pairing === 'code') makes.push({ id: p.id, name: p.name, how: 'code', testDevices: [] });
    }
  }
  return makes.sort((a, b) => Number(b.id === inUse?.id) - Number(a.id === inUse?.id));
}

/** A card machine with no link to Hatch (a standalone one): named, ready at once, a spare until it's assigned. */
export async function addCardMachine(ctx: Ctx, providerId: string) {
  const provider = paymentProvider(providerId);
  if (provider?.capabilities.cardMachines?.pairing !== 'none') throw new AppError('Pair this card machine with its code instead.', 'conflict');
  const brand = await currentBrand(ctx);
  const environment = await activeEnvironment(ctx);
  await ctx.db.insert(devices).values({
    tenantId: ctx.tenantId,
    brandId: brand.id,
    kind: 'terminal',
    name: await nextName(ctx, environment),
    status: 'active',
    pairedAt: new Date(),
    info: { provider: provider.id, environment },
  });
  await announce(ctx, brand.id);
}

/**
 * Live: a pairing code for staff to type on a card machine. It becomes a new card machine (a spare until it's
 * assigned). An earlier code nobody used is dropped. `providerId`: which connected provider (default: the one in use).
 */
export async function startPairing(ctx: Ctx, providerId?: string): Promise<{ id: string; code: string; pairBy: string | null }> {
  if ((await activeEnvironment(ctx)) === 'sandbox') throw new AppError('In test mode, add a test card machine instead.', 'conflict');
  const brand = await currentBrand(ctx);
  const { provider, access } = await providerAccess(ctx, brand.id, providerId);
  if (provider.capabilities.cardMachines?.pairing !== 'code') throw new AppError(`${provider.name} card machines don't pair with a code.`, 'conflict');
  await ctx.db.delete(devices).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.status, 'pending')));
  const name = await nextName(ctx, 'production');
  let dc;
  try {
    dc = await need(provider, 'createPairingCode')(access, `Hatch · ${name}`, crypto.randomUUID());
  } catch (e) {
    throw new AppError(e instanceof ProviderError ? `${provider.name}: ${e.message}` : `Could not reach ${provider.name}.`, 'conflict');
  }
  const [row] = await ctx.db
    .insert(devices)
    .values({
      tenantId: ctx.tenantId,
      brandId: brand.id,
      kind: 'terminal',
      name,
      status: 'pending',
      pairingCode: dc.code,
      externalId: CODE_PREFIX + dc.id,
      info: { provider: provider.id, environment: 'production', deviceCodeId: dc.id, pairBy: dc.pairBy ?? undefined },
    })
    .returning();
  await announce(ctx, brand.id);
  return { id: row!.id, code: dc.code, pairBy: dc.pairBy };
}

/** The provider says the machine signed in with its code: the card machine is ready. Idempotent. */
async function paired(db: Db, t: Terminal, deviceId: string) {
  if (t.status === 'active' && t.externalId === deviceId) return;
  await db.update(devices).set({ status: 'active', externalId: deviceId, pairingCode: null, pairedAt: new Date(), lastSeenAt: new Date() }).where(eq(devices.id, t.id));
}

/** While a code is showing, the screen checks in case the provider's notification is slow. */
export async function checkPairing(ctx: Ctx, id: string): Promise<'paired' | 'waiting' | 'expired' | 'none'> {
  const t = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, id), eq(devices.kind, 'terminal')) });
  if (!t) return 'none';
  if (t.status === 'active') return 'paired';
  const codeId = t.info?.deviceCodeId;
  if (!codeId) return 'none';
  const { provider, access } = await providerAccess(ctx, t.brandId!, providerOf(t));
  const dc = await need(provider, 'checkPairingCode')(access, codeId);
  if (dc.status === 'paired' && dc.deviceId) {
    await paired(ctx.db, t, dc.deviceId);
    await announce(ctx, t.brandId);
    return 'paired';
  }
  return dc.status === 'expired' ? 'expired' : 'waiting';
}

/** Webhook: a machine signed in with a code (platform route: finds the business from the code). */
export async function devicePaired(db: Db, deviceCodeId: string, deviceId: string): Promise<{ tenantId: string; brandId: string | null } | null> {
  const t = await db.query.devices.findFirst({ where: and(eq(devices.kind, 'terminal'), eq(devices.externalId, CODE_PREFIX + deviceCodeId)) });
  if (!t) return null;
  await paired(db, t, deviceId);
  return { tenantId: t.tenantId, brandId: t.brandId };
}

/** Test mode: add one of the provider's simulated card machines (a spare until assigned). */
export async function addTestTerminal(ctx: Ctx, testDeviceId: string, providerId?: string) {
  const brand = await currentBrand(ctx);
  const { provider } = await providerAccess(ctx, brand.id, providerId).catch(() => {
    throw new AppError('Connect card payments in test mode first (Settings, Payments).', 'conflict');
  });
  const test = provider.testDevices.find((d) => d.id === testDeviceId);
  if (!test) throw new AppError('Choose one of the test card machines.');
  await ctx.db
    .insert(devices)
    .values({ tenantId: ctx.tenantId, brandId: brand.id, kind: 'terminal', name: test.name, status: 'active', externalId: test.id, pairedAt: new Date(), info: { provider: provider.id, environment: 'sandbox' } });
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

/** Whether a card machine can take a payment now: paired, not paused, and not reported offline by its provider. */
export function canTakeCard(t: Terminal | undefined | null): boolean {
  return !!t && t.status === 'active' && !t.info?.paused && t.info?.health?.status !== 'offline';
}

/** The card machine a kiosk takes payments on right now (assigned, can take card, current mode). */
export async function activeTerminal(ctx: Ctx, kioskId: string): Promise<Terminal | null> {
  const environment = await activeEnvironment(ctx);
  const t = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.kioskId, kioskId), inMode(environment)) });
  return canTakeCard(t) ? t! : null;
}

/**
 * Ask the provider how each live card machine is (battery, connection, online), where it reports that. Screens are
 * told when something staff would act on changes (it went offline or came back, battery low), not on every percent.
 * Test machines are skipped: simulated devices have no health.
 */
export async function syncTerminalHealth(ctx: Ctx): Promise<number> {
  const rows = (await ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'terminal'), eq(devices.status, 'active'), inMode('production')) })).filter((t) => t.externalId);
  let changed = 0;
  for (const t of rows) {
    try {
      const { provider, access } = await providerAccess(ctx, t.brandId!, providerOf(t));
      if (!provider.capabilities.cardMachines?.health) continue;
      const health = await need(provider, 'health')(access, t.externalId!);
      const before = t.info?.health;
      await ctx.db.update(devices).set({ info: { ...t.info, health } }).where(eq(devices.id, t.id));
      if (before?.status !== health.status || healthProblem(before)?.text !== healthProblem(health)?.text) {
        changed++;
        await announce(ctx, t.brandId);
      }
    } catch (e) {
      log.warn('Card machine health check failed', { terminalId: t.id }, e);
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

/**
 * What a kiosk offers right now (#1): its card machine, the simulator standing in for one in development, and
 * paying at the window. The kiosk page shows it and checkout enforces it, so both agree.
 */
export async function kioskPayment(ctx: Ctx, kioskId: string, pay: { cashAccepted: boolean; windowCard: boolean }): Promise<WindowOffer & { terminal: Terminal | null; simulator: boolean }> {
  const terminal = await activeTerminal(ctx, kioskId);
  // The simulator's Approve/Decline only stand in when there is no real card machine.
  const simulator = !terminal && (await cardSimulated(ctx));
  return { ...windowOffer({ cardReady: simulator || !!terminal, cashAccepted: pay.cashAccepted, windowCard: pay.windowCard }), terminal, simulator };
}

/** Each kiosk's assigned card machine in the current mode. */
export async function terminalsByKiosk(ctx: Ctx): Promise<Map<string, Terminal>> {
  const rows = await listTerminals(ctx);
  return new Map(rows.filter((r) => r.kioskId).map((r) => [r.kioskId!, r]));
}

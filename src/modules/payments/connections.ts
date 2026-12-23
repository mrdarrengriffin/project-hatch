import { and, eq, lt, or, isNull } from 'drizzle-orm';
import { paymentConnections, tenants } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError } from '~/server/errors';
import { providerTokenKey } from '~/server/config';
import { decryptSecret, encryptSecret, signValue, verifyValue } from '~/server/crypto';
import { need, paymentProvider } from '~/providers/payments';
import { ProviderError, type Access, type PaymentProvider, type ProviderEnvironment, type ProviderId, type ProviderLocation, type Tokens } from '~/providers/payments/types';
import { getBrand } from '~/modules/tenancy/service';
import { getOverrides, getSettings, saveOverrides } from '~/modules/settings/service';
import { paymentSettings } from '~/modules/settings/groups';
import { isTestMode } from './flags';
import { reportProblem } from '~/modules/problems/service';

/**
 * Each brand's own payment accounts (D34, D49): one or more card providers, each with a live and a test-mode
 * connection. The business connects each with the provider's sign-in (OAuth); Hatch keeps the tokens encrypted and
 * refreshes them on a schedule. Money always goes straight to the business. One provider is in use for card payments
 * (Settings → Payments); card machines and payments keep their own. The rest of core reaches providers through
 * `providerAccess`.
 */

export type Connection = typeof paymentConnections.$inferSelect;
/** What the admin and KDS see: never the tokens. */
export type ConnectionView = Pick<Connection, 'id' | 'brandId' | 'provider' | 'environment' | 'merchantId' | 'businessName' | 'locationId' | 'locationName' | 'status' | 'lastError' | 'createdAt' | 'refreshedAt'>;

const view = (c: Connection): ConnectionView => ({
  id: c.id,
  brandId: c.brandId,
  provider: c.provider,
  environment: c.environment,
  merchantId: c.merchantId,
  businessName: c.businessName,
  locationId: c.locationId,
  locationName: c.locationName,
  status: c.status,
  lastError: c.lastError,
  createdAt: c.createdAt,
  refreshedAt: c.refreshedAt,
});

/** OAuth `state` lasts this long (Square's own authorization codes expire after 5 minutes). */
const STATE_TTL_MS = 15 * 60_000;
/** Refresh at least weekly (Square recommends it; its access tokens last 30 days). */
const REFRESH_AFTER_MS = 6 * 24 * 3600_000;

/** The key that encrypts every provider's tokens at rest. */
function key(): string {
  const k = providerTokenKey();
  if (!k) throw new AppError('Payments are not set up on this server (SQUARE_TOKEN_KEY is missing).', 'conflict');
  return k;
}

/** A provider Hatch has, set up on this server for `environment`. */
function providerFor(id: string, environment: ProviderEnvironment): PaymentProvider {
  const provider = paymentProvider(id);
  if (!provider) throw new AppError(`Hatch doesn't support the payment provider "${id}".`, 'conflict');
  if (!provider.available(environment)) throw new AppError(`${provider.name} ${environment === 'sandbox' ? 'test mode ' : ''}is not set up on this server.`, 'conflict');
  return provider;
}

/** The environment the business's live or test setting points at. */
export async function activeEnvironment(ctx: Ctx): Promise<ProviderEnvironment> {
  return (await getSettings(ctx, paymentSettings)).mode === 'test' ? 'sandbox' : 'production';
}

/**
 * Test mode in use (D44): the business's mode is test and a test connection exists. Kiosk, KDS and admin show a
 * banner, and orders taken now are marked test and left out of reports.
 */
export async function inTestMode(ctx: Ctx): Promise<boolean> {
  const environment = await activeEnvironment(ctx);
  if (environment !== 'sandbox') return false;
  const rows = await ctx.db
    .select({ environment: paymentConnections.environment })
    .from(paymentConnections)
    .where(and(eq(paymentConnections.tenantId, ctx.tenantId), eq(paymentConnections.environment, 'sandbox')))
    .limit(1);
  return isTestMode(environment, rows);
}

async function connectionRow(ctx: Ctx, brandId: string, providerId: string, environment: ProviderEnvironment) {
  return ctx.db.query.paymentConnections.findFirst({
    where: and(
      eq(paymentConnections.tenantId, ctx.tenantId),
      eq(paymentConnections.brandId, brandId),
      eq(paymentConnections.provider, providerId as ProviderId),
      eq(paymentConnections.environment, environment),
    ),
  });
}

/**
 * Which connected provider takes the brand's card payments (D49): the one chosen in Settings → Payments, or the first
 * connected if that one isn't connected in this mode. Card machines keep the provider they were paired with.
 */
async function inUseRow(ctx: Ctx, brandId: string, environment: ProviderEnvironment) {
  const rows = await ctx.db.query.paymentConnections.findMany({
    where: and(eq(paymentConnections.tenantId, ctx.tenantId), eq(paymentConnections.brandId, brandId), eq(paymentConnections.environment, environment)),
  });
  if (!rows.length) return undefined;
  const chosen = (await getSettings(ctx, paymentSettings)).cardProvider;
  return rows.find((r) => r.provider === chosen) ?? rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
}

/** The connection in use now (live or test, per the business's mode). */
export async function getConnection(ctx: Ctx, brandId: string): Promise<ConnectionView | null> {
  const c = await inUseRow(ctx, brandId, await activeEnvironment(ctx));
  return c ? view(c) : null;
}

/** The provider chosen in Settings → Payments when it needs no account (a standalone card machine), else null. */
async function chosenWithoutAccount(ctx: Ctx): Promise<PaymentProvider | null> {
  const chosen = paymentProvider((await getSettings(ctx, paymentSettings)).cardProvider ?? '');
  return chosen?.capabilities.connect === 'none' ? chosen : null;
}

/** The provider in use in the current mode, for screens that follow its capabilities (D49). */
export async function brandProvider(ctx: Ctx, brandId: string): Promise<PaymentProvider | null> {
  const own = await chosenWithoutAccount(ctx);
  if (own) return own;
  const c = await inUseRow(ctx, brandId, await activeEnvironment(ctx));
  return c ? paymentProvider(c.provider) : null;
}

/** Settings → Payments: card payments use this provider (business-wide): a connected one, or one with no account. */
export async function useCardProvider(ctx: Ctx, providerId: ProviderId) {
  const provider = paymentProvider(providerId);
  if (!provider) throw new AppError('Choose a card provider Hatch supports.');
  if (provider.capabilities.connect !== 'none') {
    const connected = await ctx.db.query.paymentConnections.findFirst({ where: and(eq(paymentConnections.tenantId, ctx.tenantId), eq(paymentConnections.provider, provider.id)) });
    if (!connected) throw new AppError(`Connect ${provider.name} first.`, 'conflict');
  }
  const current = await getOverrides(ctx, paymentSettings, 'account', ctx.tenantId);
  await saveOverrides(ctx, paymentSettings, 'account', ctx.tenantId, { ...current, cardProvider: provider.id });
}

export async function listConnections(ctx: Ctx): Promise<ConnectionView[]> {
  return (await ctx.db.query.paymentConnections.findMany({ where: eq(paymentConnections.tenantId, ctx.tenantId) })).map(view);
}

// ---------- Connecting ----------

interface State {
  /** Tenant id and the origin to send the owner back to. */
  t: string;
  o: string;
  b: string;
  /** The provider (links signed before D49 have none: they were Square's). */
  p?: ProviderId;
  e: ProviderEnvironment;
  u: string | null;
  x: number;
}

/** Step 1 (owner, on the business's own address): where to send them to approve Hatch on the provider. */
export async function connectUrl(ctx: Ctx, brandId: string, providerId: ProviderId, environment: ProviderEnvironment, returnOrigin: string): Promise<string> {
  await getBrand(ctx, brandId);
  const provider = providerFor(providerId, environment);
  const state = await signValue({ t: ctx.tenantId, o: returnOrigin, b: brandId, p: provider.id, e: environment, u: ctx.user?.id ?? null, x: Date.now() + STATE_TTL_MS } satisfies State, key());
  return need(provider, 'authorizeUrl')(environment, state);
}

async function save(db: Db, tenantId: string, brandId: string, provider: PaymentProvider, environment: ProviderEnvironment, tokens: Tokens, locations: ProviderLocation[], userId: string | null) {
  // One location is the common case for a truck: pick it; otherwise the owner chooses.
  const only = locations.length === 1 ? locations[0]! : null;
  const values = {
    tenantId,
    brandId,
    provider: provider.id,
    environment,
    merchantId: tokens.accountId,
    businessName: locations[0]?.businessName ?? '',
    locationId: only?.id ?? null,
    locationName: only?.name ?? null,
    currency: only?.currency ?? locations[0]?.currency ?? 'GBP',
    accessToken: await encryptSecret(tokens.accessToken, key()),
    refreshToken: tokens.refreshToken ? await encryptSecret(tokens.refreshToken, key()) : null,
    expiresAt: tokens.expiresAt,
    status: 'connected' as const,
    lastError: null,
    connectedBy: userId,
    refreshedAt: new Date(),
  };
  await db.insert(paymentConnections).values(values).onConflictDoUpdate({ target: [paymentConnections.brandId, paymentConnections.provider, paymentConnections.environment], set: values });
}

/**
 * The business a connect link was for, when the link is one Hatch signed, even if it has expired: so a failed connect
 * is logged against that business. Null for anything else.
 */
export async function connectStateTenant(params: URLSearchParams): Promise<string | null> {
  const state = await verifyValue<State>(params.get('state') ?? '', key()).catch(() => null);
  return state?.t ?? null;
}

async function readState(providerId: string, params: URLSearchParams): Promise<State> {
  const state = await verifyValue<State>(params.get('state') ?? '', key());
  if (!state || state.x < Date.now() || (state.p ?? 'square') !== providerId) throw new AppError('That connection link has expired. Please try again from the admin.');
  return state;
}

/**
 * Step 2 (the provider sends the owner back to Hatch's fixed return address with a code): pass them, code and all, to
 * their own business's address, where they are signed in. Nothing is stored here: anyone could have been sent the link.
 */
export async function returnToBusiness(providerId: string, params: URLSearchParams): Promise<string> {
  const state = await readState(providerId, params);
  return `${state.o}/admin/settings/payments/connect/${encodeURIComponent(providerId)}/finish?${params}`;
}

/**
 * Step 3 (on the business's own address): swap the code for tokens and store them on the brand named in the signed
 * state, only for the signed-in person who started it (D75): an owner can't have someone else approve their link and
 * end up with that person's account. Returns where to send the owner next.
 */
export async function finishConnect(ctx: Ctx, providerId: string, params: URLSearchParams): Promise<string> {
  const state = await readState(providerId, params);
  if (state.t !== ctx.tenantId || !state.u || state.u !== ctx.user?.id) throw new AppError('Someone else started this connection. Please start again from Payments.', 'forbidden');
  const provider = providerFor(providerId, state.e);
  const back = (q: string) => `${state.o}/admin/settings/payments?${q}`;
  if (params.get('error')) return back(`error=${encodeURIComponent(params.get('error_description') ?? `${provider.name} connection was cancelled.`)}`);
  const code = params.get('code');
  if (!code) return back(`error=${encodeURIComponent(`No authorisation code from ${provider.name}.`)}`);
  const tokens = await need(provider, 'exchangeCode')(state.e, code);
  const locations = await need(provider, 'locations')(state.e, tokens.accessToken);
  await save(ctx.db, ctx.tenantId, state.b, provider, state.e, tokens, locations, state.u);
  return back('connected=1');
}

/**
 * Test mode shortcut: Square's sandbox makes OAuth awkward (its test seller dashboard must be open first), so an
 * owner can paste a sandbox access token from the developer dashboard instead.
 */
export async function connectSandboxToken(ctx: Ctx, brandId: string, providerId: ProviderId, accessToken: string) {
  await getBrand(ctx, brandId);
  const provider = providerFor(providerId, 'sandbox');
  let locations: ProviderLocation[];
  try {
    locations = await need(provider, 'locations')('sandbox', accessToken.trim());
  } catch (e) {
    throw new AppError(e instanceof ProviderError ? `${provider.name} didn't accept that test access token: ${e.message}` : `Could not reach ${provider.name}.`);
  }
  const tokens: Tokens = { accessToken: accessToken.trim(), refreshToken: null, expiresAt: null, accountId: 'sandbox' };
  await save(ctx.db, ctx.tenantId, brandId, provider, 'sandbox', tokens, locations, ctx.user?.id ?? null);
}

// ---------- Using a connection ----------

/** What core takes payments with: the brand's provider and working credentials. */
export interface ProviderAccess {
  provider: PaymentProvider;
  access: Access;
  connection: Connection;
}

/**
 * A provider's credentials for the brand in the current mode (live or test); refreshes the token first if it's due.
 * `providerId`: the provider a card machine or payment belongs to; without it, the one in use.
 */
export async function providerAccess(ctx: Ctx, brandId: string, providerId?: string | null): Promise<ProviderAccess> {
  const environment = await activeEnvironment(ctx);
  const c = providerId ? await connectionRow(ctx, brandId, providerId, environment) : await inUseRow(ctx, brandId, environment);
  if (!c || c.status !== 'connected') {
    const name = providerId ? (paymentProvider(providerId)?.name ?? providerId) : 'Card payments';
    throw new AppError(`${name} ${environment === 'sandbox' ? 'in test mode ' : ''}isn't connected. Connect it in Admin → Settings → Payments.`, 'conflict');
  }
  const provider = providerFor(c.provider, c.environment);
  if (!c.locationId) throw new AppError(`Choose which ${provider.name} location this brand uses (Admin → Settings → Payments).`, 'conflict');
  const due = c.refreshToken && (!c.refreshedAt || Date.now() - c.refreshedAt.getTime() > REFRESH_AFTER_MS);
  const token = due ? await refresh(ctx.db, c) : await decryptSecret(c.accessToken, key());
  return { provider, access: { environment: c.environment, token, locationId: c.locationId, currency: c.currency }, connection: c };
}

async function refresh(db: Db, c: Connection): Promise<string> {
  const provider = providerFor(c.provider, c.environment);
  try {
    const t = await need(provider, 'refresh')(c.environment, await decryptSecret(c.refreshToken!, key()));
    await db
      .update(paymentConnections)
      .set({ accessToken: await encryptSecret(t.accessToken, key()), expiresAt: t.expiresAt, refreshedAt: new Date(), status: 'connected', lastError: null })
      .where(eq(paymentConnections.id, c.id));
    return t.accessToken;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // A revoked or invalid grant won't fix itself: the owner must reconnect.
    const revoked = (provider.isRevoked?.(e) ?? false);
    await db.update(paymentConnections).set({ status: revoked ? 'revoked' : 'error', lastError: message }).where(eq(paymentConnections.id, c.id));
    throw new AppError(revoked ? `${provider.name} access was withdrawn. Reconnect it in the admin.` : `Could not refresh ${provider.name} access: ${message}`, 'conflict');
  }
}

/** Cron: refresh every connection not refreshed in the last few days, so tokens never lapse. */
export async function refreshDueConnections(db: Db): Promise<number> {
  const due = await db.query.paymentConnections.findMany({
    where: and(eq(paymentConnections.status, 'connected'), or(isNull(paymentConnections.refreshedAt), lt(paymentConnections.refreshedAt, new Date(Date.now() - REFRESH_AFTER_MS)))),
  });
  let n = 0;
  for (const c of due.filter((c) => c.refreshToken)) {
    try {
      await refresh(db, c);
      n++;
    } catch (err) {
      await reportProblem(db, c.tenantId, 'payments', `Refreshing the ${paymentProvider(c.provider)?.name ?? c.provider} connection failed`, err);
    }
  }
  return n;
}

/** Locations on the brand's account, for the owner to choose from. */
export async function connectionLocations(ctx: Ctx, brandId: string, providerId: ProviderId, environment: ProviderEnvironment): Promise<ProviderLocation[]> {
  const c = await connectionRow(ctx, brandId, providerId, environment);
  if (!c || c.status !== 'connected') return [];
  const token = await decryptSecret(c.accessToken, key());
  return need(providerFor(c.provider, c.environment), 'locations')(c.environment, token);
}

export async function chooseLocation(ctx: Ctx, brandId: string, providerId: ProviderId, environment: ProviderEnvironment, locationId: string) {
  const loc = (await connectionLocations(ctx, brandId, providerId, environment)).find((l) => l.id === locationId);
  if (!loc) throw new AppError('That location is not on this account.');
  await ctx.db
    .update(paymentConnections)
    .set({ locationId: loc.id, locationName: loc.name, currency: loc.currency ?? 'GBP' })
    .where(
      and(
        eq(paymentConnections.tenantId, ctx.tenantId),
        eq(paymentConnections.brandId, brandId),
        eq(paymentConnections.provider, providerId),
        eq(paymentConnections.environment, environment),
      ),
    );
}

/** Disconnect: tell the provider to drop Hatch's access (best effort), then forget the tokens. */
export async function disconnect(ctx: Ctx, brandId: string, providerId: ProviderId, environment: ProviderEnvironment) {
  const c = await connectionRow(ctx, brandId, providerId, environment);
  if (!c) return;
  if (c.refreshToken) {
    try {
      await need(providerFor(c.provider, c.environment), 'revoke')(c.environment, await decryptSecret(c.accessToken, key()));
    } catch (err) {
      await reportProblem(ctx.db, ctx.tenantId, 'payments', 'Telling the payment provider to drop access failed (removed here anyway)', err);
    }
  }
  await ctx.db.delete(paymentConnections).where(eq(paymentConnections.id, c.id));
}

/** Webhook: the business removed Hatch from its account on the provider's dashboard. */
export async function markRevoked(db: Db, provider: PaymentProvider, accountId: string) {
  await db
    .update(paymentConnections)
    .set({ status: 'revoked', lastError: `Disconnected from the ${provider.name} dashboard.` })
    .where(and(eq(paymentConnections.provider, provider.id), eq(paymentConnections.merchantId, accountId)));
}

/** For platform routes (webhooks, OAuth return) that arrive without a business address. */
export async function tenantById(db: Db, id: string) {
  return (await db.query.tenants.findFirst({ where: eq(tenants.id, id) })) ?? null;
}

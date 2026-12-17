import { and, eq, lt, or, isNull } from 'drizzle-orm';
import { paymentConnections, tenants } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError } from '~/server/errors';
import { decryptSecret, encryptSecret, signValue, verifyValue } from '~/server/crypto';
import { authorizeUrl, listLocations, obtainToken, refreshAccess, revokeToken, SquareError, type SquareLocation, type Tokens } from '~/providers/payments/square/api';
import { squareApp, tokenKey, type SquareApp, type SquareEnvironment } from '~/providers/payments/square/config';
import { getBrand } from '~/modules/tenancy/service';
import { getSettings } from '~/modules/settings/service';
import { paymentSettings } from '~/modules/settings/groups';
import { isTestMode } from './flags';
import { reportProblem } from '~/modules/problems/service';

/**
 * Each brand's own Square account (D34). The business connects it with Square's OAuth ("Connect Square"); Hatch
 * keeps the tokens encrypted and refreshes them on a schedule. Money always goes straight to the business.
 */

export type Connection = typeof paymentConnections.$inferSelect;
/** What the admin and KDS see: never the tokens. */
export type ConnectionView = Pick<Connection, 'id' | 'brandId' | 'environment' | 'merchantId' | 'businessName' | 'locationId' | 'locationName' | 'status' | 'lastError' | 'createdAt' | 'refreshedAt'>;

const view = (c: Connection): ConnectionView => ({
  id: c.id,
  brandId: c.brandId,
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

/** OAuth `state` lasts this long: Square's own authorization codes expire after 5 minutes. */
const STATE_TTL_MS = 15 * 60_000;
/** Square recommends refreshing at least weekly; access tokens last 30 days. */
const REFRESH_AFTER_MS = 6 * 24 * 3600_000;

function key(): string {
  const k = tokenKey();
  if (!k) throw new AppError('Square is not set up on this server (SQUARE_TOKEN_KEY is missing).', 'conflict');
  return k;
}

function appFor(environment: SquareEnvironment): SquareApp {
  const app = squareApp(environment);
  if (!app) throw new AppError(`Square ${environment === 'sandbox' ? 'test mode' : ''} is not set up on this server.`.replace('  ', ' '), 'conflict');
  return app;
}

/** The environment the business's Square mode setting points at. */
export async function activeEnvironment(ctx: Ctx): Promise<SquareEnvironment> {
  return (await getSettings(ctx, paymentSettings)).squareMode === 'test' ? 'sandbox' : 'production';
}

/**
 * Test mode in use (D44): Square mode is test and a test connection exists. Kiosk, KDS and admin show a banner, and
 * orders taken now are marked test and left out of reports.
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

async function connectionRow(ctx: Ctx, brandId: string, environment: SquareEnvironment) {
  return ctx.db.query.paymentConnections.findFirst({
    where: and(eq(paymentConnections.tenantId, ctx.tenantId), eq(paymentConnections.brandId, brandId), eq(paymentConnections.environment, environment)),
  });
}

/** The connection in use now (live or test, per the business's Square mode). */
export async function getConnection(ctx: Ctx, brandId: string): Promise<ConnectionView | null> {
  const c = await connectionRow(ctx, brandId, await activeEnvironment(ctx));
  return c ? view(c) : null;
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
  e: SquareEnvironment;
  u: string | null;
  x: number;
}

/** Step 1 (owner, on the business's own address): where to send them to approve Hatch on Square. */
export async function connectUrl(ctx: Ctx, brandId: string, environment: SquareEnvironment, returnOrigin: string): Promise<string> {
  await getBrand(ctx, brandId);
  const app = appFor(environment);
  const state = await signValue({ t: ctx.tenantId, o: returnOrigin, b: brandId, e: environment, u: ctx.user?.id ?? null, x: Date.now() + STATE_TTL_MS } satisfies State, key());
  return authorizeUrl(app, state);
}

async function save(db: Db, tenantId: string, brandId: string, environment: SquareEnvironment, tokens: Pick<Tokens, 'access_token' | 'refresh_token' | 'expires_at' | 'merchant_id'>, locations: SquareLocation[], userId: string | null) {
  const active = locations.filter((l) => l.status === 'ACTIVE');
  // One active location is the common case for a truck: pick it; otherwise the owner chooses.
  const only = active.length === 1 ? active[0]! : null;
  const values = {
    tenantId,
    brandId,
    provider: 'square' as const,
    environment,
    merchantId: tokens.merchant_id,
    businessName: active[0]?.business_name ?? '',
    locationId: only?.id ?? null,
    locationName: only?.name ?? null,
    currency: only?.currency ?? active[0]?.currency ?? 'GBP',
    accessToken: await encryptSecret(tokens.access_token, key()),
    refreshToken: tokens.refresh_token ? await encryptSecret(tokens.refresh_token, key()) : null,
    expiresAt: tokens.expires_at ? new Date(tokens.expires_at) : null,
    status: 'connected' as const,
    lastError: null,
    connectedBy: userId,
    refreshedAt: new Date(),
  };
  await db.insert(paymentConnections).values(values).onConflictDoUpdate({ target: [paymentConnections.brandId, paymentConnections.environment], set: values });
}

/**
 * Step 2 (Square sends the owner back to Hatch's fixed return address with a code): swap it for tokens and store
 * them on the brand named in the signed state. Returns where to send the owner next.
 */
export async function finishConnect(db: Db, params: URLSearchParams): Promise<string> {
  const state = await verifyValue<State>(params.get('state') ?? '', key());
  if (!state || state.x < Date.now()) throw new AppError('That Square connection link has expired. Please try again from the admin.');
  const back = (q: string) => `${state.o}/admin/settings/square?${q}`;
  if (params.get('error')) return back(`error=${encodeURIComponent(params.get('error_description') ?? 'Square connection was cancelled.')}`);
  const code = params.get('code');
  if (!code) return back('error=No+authorisation+code+from+Square.');
  const app = appFor(state.e);
  const tokens = await obtainToken(app, code);
  const locations = await listLocations(app, tokens.access_token);
  await save(db, state.t, state.b, state.e, tokens, locations, state.u);
  return back('connected=1');
}

/**
 * Test mode shortcut: Square's sandbox makes OAuth awkward (its test seller dashboard must be open first), so an
 * owner can paste a sandbox access token from the developer dashboard instead.
 */
export async function connectSandboxToken(ctx: Ctx, brandId: string, accessToken: string) {
  await getBrand(ctx, brandId);
  const app = appFor('sandbox');
  let locations: SquareLocation[];
  try {
    locations = await listLocations(app, accessToken.trim());
  } catch (e) {
    throw new AppError(e instanceof SquareError ? `Square didn't accept that test access token: ${e.message}` : 'Could not reach Square.');
  }
  await save(ctx.db, ctx.tenantId, brandId, 'sandbox', { access_token: accessToken.trim(), merchant_id: 'sandbox', expires_at: '' }, locations, ctx.user?.id ?? null);
}

// ---------- Using a connection ----------

/** The brand's Square app, a working access token and its location; refreshes the token first if it's due. */
export async function squareAccess(ctx: Ctx, brandId: string): Promise<{ app: SquareApp; token: string; locationId: string; currency: string; connection: Connection }> {
  const environment = await activeEnvironment(ctx);
  const c = await connectionRow(ctx, brandId, environment);
  if (!c || c.status !== 'connected') {
    throw new AppError(`Square ${environment === 'sandbox' ? 'test mode ' : ''}isn't connected. Connect it in Admin → Settings → Square.`, 'conflict');
  }
  if (!c.locationId) throw new AppError('Choose which Square location this brand uses (Admin → Settings → Square).', 'conflict');
  const app = appFor(c.environment);
  const due = c.refreshToken && (!c.refreshedAt || Date.now() - c.refreshedAt.getTime() > REFRESH_AFTER_MS);
  const token = due ? await refresh(ctx.db, c) : await decryptSecret(c.accessToken, key());
  return { app, token, locationId: c.locationId, currency: c.currency, connection: c };
}

async function refresh(db: Db, c: Connection): Promise<string> {
  const app = appFor(c.environment);
  try {
    const t = await refreshAccess(app, await decryptSecret(c.refreshToken!, key()));
    await db
      .update(paymentConnections)
      .set({ accessToken: await encryptSecret(t.access_token, key()), expiresAt: new Date(t.expires_at), refreshedAt: new Date(), status: 'connected', lastError: null })
      .where(eq(paymentConnections.id, c.id));
    return t.access_token;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // A revoked or invalid grant won't fix itself: the owner must reconnect.
    const revoked = e instanceof SquareError && (e.status === 401 || e.code === 'invalid_grant');
    await db.update(paymentConnections).set({ status: revoked ? 'revoked' : 'error', lastError: message }).where(eq(paymentConnections.id, c.id));
    throw new AppError(revoked ? 'Square access was withdrawn. Reconnect Square in the admin.' : `Could not refresh Square access: ${message}`, 'conflict');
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
      await reportProblem(db, c.tenantId, 'square', 'Refreshing the Square connection failed', err);
    }
  }
  return n;
}

/** Locations on the brand's Square account, for the owner to choose from. */
export async function connectionLocations(ctx: Ctx, brandId: string, environment: SquareEnvironment): Promise<SquareLocation[]> {
  const c = await connectionRow(ctx, brandId, environment);
  if (!c || c.status !== 'connected') return [];
  const token = await decryptSecret(c.accessToken, key());
  return (await listLocations(appFor(c.environment), token)).filter((l) => l.status === 'ACTIVE');
}

export async function chooseLocation(ctx: Ctx, brandId: string, environment: SquareEnvironment, locationId: string) {
  const loc = (await connectionLocations(ctx, brandId, environment)).find((l) => l.id === locationId);
  if (!loc) throw new AppError('That location is not on this Square account.');
  await ctx.db
    .update(paymentConnections)
    .set({ locationId: loc.id, locationName: loc.name, currency: loc.currency ?? 'GBP' })
    .where(and(eq(paymentConnections.tenantId, ctx.tenantId), eq(paymentConnections.brandId, brandId), eq(paymentConnections.environment, environment)));
}

/** Disconnect: tell Square to drop Hatch's access (best effort), then forget the tokens. */
export async function disconnect(ctx: Ctx, brandId: string, environment: SquareEnvironment) {
  const c = await connectionRow(ctx, brandId, environment);
  if (!c) return;
  if (c.refreshToken) {
    try {
      await revokeToken(appFor(c.environment), await decryptSecret(c.accessToken, key()));
    } catch (err) {
      await reportProblem(ctx.db, ctx.tenantId, 'square', 'Telling Square to drop access failed (removed here anyway)', err);
    }
  }
  await ctx.db.delete(paymentConnections).where(eq(paymentConnections.id, c.id));
}

/** Webhook: the business removed Hatch from its Square dashboard. */
export async function markRevoked(db: Db, merchantId: string) {
  await db.update(paymentConnections).set({ status: 'revoked', lastError: 'Disconnected from the Square dashboard.' }).where(eq(paymentConnections.merchantId, merchantId));
}

/** For platform routes (webhooks, OAuth return) that arrive without a business address. */
export async function tenantById(db: Db, id: string) {
  return (await db.query.tenants.findFirst({ where: eq(tenants.id, id) })) ?? null;
}

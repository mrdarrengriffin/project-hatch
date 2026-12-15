import type { SquareApp } from './config';

/**
 * Square's REST API with plain fetch (D34). Reference checked against developer.squareup.com (API version below).
 * Money is in minor units (pence). Every call names the API version so Square's changes never surprise us.
 */
export const SQUARE_VERSION = '2026-11-18';

/** What Hatch asks a business to allow when it connects (shown on Square's approval screen). */
export const SCOPES = ['MERCHANT_PROFILE_READ', 'PAYMENTS_READ', 'PAYMENTS_WRITE', 'DEVICE_CREDENTIAL_MANAGEMENT', 'DEVICES_READ'];

export class SquareError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function call<T>(app: SquareApp, path: string, init: { method?: string; token?: string; body?: unknown; auth?: string } = {}): Promise<T> {
  const res = await fetch(`${app.baseUrl}${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: {
      'Square-Version': SQUARE_VERSION,
      'Content-Type': 'application/json',
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...(init.auth ? { Authorization: init.auth } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as { errors?: { detail?: string; code?: string }[]; message?: string; type?: string };
  if (!res.ok || data.errors?.length) {
    const e = data.errors?.[0];
    throw new SquareError(e?.detail ?? data.message ?? `Square returned ${res.status}`, res.status, e?.code ?? data.type ?? null);
  }
  return data as T;
}

// ---------- OAuth (code flow: Hatch's app secret, no PKCE) ----------

/** Where the business approves Hatch. The return address is the one registered on Square's dashboard. */
export function authorizeUrl(app: SquareApp, state: string): string {
  const q = new URLSearchParams({ client_id: app.applicationId, scope: SCOPES.join(' '), state });
  // Production must ask the seller to sign in each time; sandbox ignores it.
  if (app.environment === 'production') q.set('session', 'false');
  return `${app.baseUrl}/oauth2/authorize?${q}`;
}

export interface Tokens {
  access_token: string;
  refresh_token?: string;
  /** ISO time; access tokens last 30 days. */
  expires_at: string;
  merchant_id: string;
}

export function obtainToken(app: SquareApp, code: string): Promise<Tokens> {
  return call(app, '/oauth2/token', { body: { client_id: app.applicationId, client_secret: app.applicationSecret, code, grant_type: 'authorization_code' } });
}

/** A fresh access token; the refresh token (code flow) doesn't expire and stays the same. */
export function refreshAccess(app: SquareApp, refreshToken: string): Promise<Tokens> {
  return call(app, '/oauth2/token', { body: { client_id: app.applicationId, client_secret: app.applicationSecret, grant_type: 'refresh_token', refresh_token: refreshToken } });
}

/** Disconnect: Hatch gives up its access to the business's Square account. */
export function revokeToken(app: SquareApp, accessToken: string): Promise<{ success: boolean }> {
  return call(app, '/oauth2/revoke', { auth: `Client ${app.applicationSecret}`, body: { client_id: app.applicationId, access_token: accessToken } });
}

// ---------- Locations ----------

export interface SquareLocation {
  id: string;
  name: string;
  status: string;
  currency?: string;
  country?: string;
  business_name?: string;
}

export async function listLocations(app: SquareApp, token: string): Promise<SquareLocation[]> {
  return (await call<{ locations?: SquareLocation[] }>(app, '/v2/locations', { token })).locations ?? [];
}

export { call as squareCall };

// ---------- Devices: pairing a Square Terminal (Terminal API mode) ----------

export interface DeviceCode {
  id: string;
  /** What staff type on the Terminal ("Sign in with device code"). */
  code: string;
  name?: string;
  location_id?: string;
  /** Pair before this time (codes last 5 minutes). */
  pair_by?: string;
  status: 'UNKNOWN' | 'UNPAIRED' | 'PAIRED' | 'EXPIRED';
  /** Set once the Terminal has signed in with the code. */
  device_id?: string;
}

/** A code for a Square Terminal to sign in with; only codes made this way can take Terminal API checkouts. */
export async function createDeviceCode(app: SquareApp, token: string, locationId: string, name: string, idempotencyKey: string): Promise<DeviceCode> {
  const res = await call<{ device_code: DeviceCode }>(app, '/v2/devices/codes', {
    token,
    body: { idempotency_key: idempotencyKey, device_code: { name, product_type: 'TERMINAL_API', location_id: locationId } },
  });
  return res.device_code;
}

export async function getDeviceCode(app: SquareApp, token: string, id: string): Promise<DeviceCode> {
  return (await call<{ device_code: DeviceCode }>(app, `/v2/devices/codes/${encodeURIComponent(id)}`, { token })).device_code;
}

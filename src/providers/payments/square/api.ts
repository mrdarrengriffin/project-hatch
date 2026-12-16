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

// ---------- Devices: a paired Terminal's health (Devices API, refreshed by Square about every 15 minutes) ----------

/** What Square reports about a device. Docs show status both as a string and as { category }; both are read. */
export interface SquareDevice {
  id: string;
  attributes?: { type?: string; manufacturer?: string; model?: string; name?: string; manufacturers_id?: string; version?: string; updated_at?: string };
  status?: string | { category?: string };
  components?: {
    type: string;
    application_details?: { application_type?: string; version?: string; session_location?: string; device_code_id?: string };
    battery_details?: { visible_percent?: number; external_power?: string };
    wifi_details?: { active?: boolean; ssid?: string; ip_address_v4?: string; ip_v4_address?: string; secure_connection?: string; signal_strength?: { value?: number } };
    ethernet_details?: { active?: boolean; ip_address_v4?: string };
  }[];
}

/** A device by the id pairing gave us. Square's Devices API ids may carry a `device:` prefix, so try both. */
export async function getDevice(app: SquareApp, token: string, deviceId: string): Promise<SquareDevice> {
  try {
    return (await call<{ device: SquareDevice }>(app, `/v2/devices/${encodeURIComponent(deviceId)}`, { token })).device;
  } catch (e) {
    if (!(e instanceof SquareError) || e.status !== 404 || deviceId.startsWith('device:')) throw e;
    return (await call<{ device: SquareDevice }>(app, `/v2/devices/${encodeURIComponent('device:' + deviceId)}`, { token })).device;
  }
}

// ---------- Terminal checkouts: a payment on a paired Square Terminal ----------

export type CheckoutStatus = 'PENDING' | 'IN_PROGRESS' | 'CANCEL_REQUESTED' | 'CANCELED' | 'COMPLETED';

export interface TerminalCheckout {
  id: string;
  status: CheckoutStatus;
  reference_id?: string;
  /** Set once COMPLETED. */
  payment_ids?: string[];
  cancel_reason?: string;
}

export interface NewCheckout {
  idempotencyKey: string;
  amountPence: number;
  currency: string;
  deviceId: string;
  /** Hatch's order id, so the checkout can be traced from Square's dashboard. */
  referenceId: string;
  note: string;
  allowTipping: boolean;
  skipReceiptScreen: boolean;
}

export async function createTerminalCheckout(app: SquareApp, token: string, c: NewCheckout): Promise<TerminalCheckout> {
  const res = await call<{ checkout: TerminalCheckout }>(app, '/v2/terminals/checkouts', {
    token,
    body: {
      idempotency_key: c.idempotencyKey,
      checkout: {
        amount_money: { amount: c.amountPence, currency: c.currency },
        reference_id: c.referenceId,
        note: c.note.slice(0, 250),
        // Give up if nobody pays within 3 minutes; the kiosk shows the failure and its basket.
        deadline_duration: 'PT3M',
        device_options: { device_id: c.deviceId, skip_receipt_screen: c.skipReceiptScreen, tip_settings: { allow_tipping: c.allowTipping } },
      },
    },
  });
  return res.checkout;
}

export async function getTerminalCheckout(app: SquareApp, token: string, id: string): Promise<TerminalCheckout> {
  return (await call<{ checkout: TerminalCheckout }>(app, `/v2/terminals/checkouts/${encodeURIComponent(id)}`, { token })).checkout;
}

/** Pending: cancelled at once. In progress: Square asks the Terminal; if the customer already paid, it completes. */
export async function cancelTerminalCheckout(app: SquareApp, token: string, id: string): Promise<TerminalCheckout> {
  return (await call<{ checkout: TerminalCheckout }>(app, `/v2/terminals/checkouts/${encodeURIComponent(id)}/cancel`, { token, method: 'POST' })).checkout;
}

export interface SquarePayment {
  id: string;
  status: string;
  amount_money?: { amount: number; currency: string };
  tip_money?: { amount: number; currency: string };
  total_money?: { amount: number; currency: string };
}

/** The payment behind a completed checkout: the permanent record, with any tip. */
export async function getPayment(app: SquareApp, token: string, id: string): Promise<SquarePayment> {
  return (await call<{ payment: SquarePayment }>(app, `/v2/payments/${encodeURIComponent(id)}`, { token })).payment;
}

// ---------- Refunds ----------

export interface SquareRefund {
  id: string;
  /** PENDING until the card network confirms; COMPLETED; or FAILED / REJECTED. */
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REJECTED';
  payment_id?: string;
}

/** Money back to the card a payment was taken on (partial refunds allowed, up to a year after). */
export async function refundPayment(
  app: SquareApp,
  token: string,
  r: { idempotencyKey: string; paymentId: string; amountPence: number; currency: string; reason: string },
): Promise<SquareRefund> {
  const res = await call<{ refund: SquareRefund }>(app, '/v2/refunds', {
    token,
    body: { idempotency_key: r.idempotencyKey, payment_id: r.paymentId, amount_money: { amount: r.amountPence, currency: r.currency }, reason: r.reason.slice(0, 192) },
  });
  return res.refund;
}

export async function getRefund(app: SquareApp, token: string, id: string): Promise<SquareRefund> {
  return (await call<{ refund: SquareRefund }>(app, `/v2/refunds/${encodeURIComponent(id)}`, { token })).refund;
}

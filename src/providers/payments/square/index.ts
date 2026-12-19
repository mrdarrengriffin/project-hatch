import { hmacBase64, safeEqual } from '~/server/crypto';
import type { Access, CheckoutResult, PaymentProvider, ProviderEnvironment, ProviderEvent, RefundResult, Tokens } from '../types';
import {
  authorizeUrl,
  cancelTerminalCheckout,
  createDeviceCode,
  createTerminalCheckout,
  getDevice,
  getDeviceCode,
  getPayment,
  getRefund,
  getTerminalCheckout,
  listLocations,
  obtainToken,
  refreshAccess,
  refundPayment,
  revokeToken,
  SquareError,
  type SquareRefund,
  type TerminalCheckout,
  type Tokens as SquareTokens,
} from './api';
import { missingConfig, squareApp, type SquareApp } from './config';
import { readHealth } from './device-health';
import { TEST_DEVICES } from './test-devices';

/**
 * Square as a payment provider (D34-D38, D49): OAuth connection, Square Terminal checkouts (Terminal API: the amount
 * is sent to the machine and a webhook says how it went), refunds, device codes and health. The REST calls are in
 * `api.ts`; this turns them into Hatch's shapes.
 */

function app(environment: ProviderEnvironment): SquareApp {
  const a = squareApp(environment);
  if (!a) throw new SquareError(`Square ${environment === 'sandbox' ? 'test mode ' : ''}is not set up on this server.`, 0, 'not_configured');
  return a;
}

const tokens = (t: SquareTokens): Tokens => ({
  accessToken: t.access_token,
  refreshToken: t.refresh_token ?? null,
  expiresAt: t.expires_at ? new Date(t.expires_at) : null,
  accountId: t.merchant_id,
});

function checkout(c: TerminalCheckout): CheckoutResult {
  if (c.status === 'COMPLETED' && c.payment_ids?.[0]) return { id: c.id, status: 'completed', paymentId: c.payment_ids[0] };
  if (c.status === 'CANCELED') return { id: c.id, status: 'cancelled' };
  return { id: c.id, status: 'pending' };
}

function refund(r: SquareRefund): RefundResult {
  const status = r.status === 'COMPLETED' ? 'completed' : r.status === 'FAILED' || r.status === 'REJECTED' ? 'failed' : 'pending';
  return { id: r.id, status, rejected: r.status === 'REJECTED' };
}

/** Square signs each webhook with HMAC-SHA256 of the notification URL plus the raw body (live and test apps differ). */
async function verified(url: URL, body: string, signature: string): Promise<boolean> {
  if (!signature) return false;
  const notificationUrl = `${url.origin}${url.pathname}`;
  for (const env of ['production', 'sandbox'] as const) {
    const key = squareApp(env)?.webhookSignatureKey;
    if (key && safeEqual(await hmacBase64(key, notificationUrl + body), signature)) return true;
  }
  return false;
}

interface SquareEvent {
  type?: string;
  merchant_id?: string;
  event_id?: string;
  data?: { type?: string; id?: string; object?: Record<string, any> };
}

export const square: PaymentProvider = {
  id: 'square',
  name: 'Square',
  description: 'Square Terminal card machines. Payments go straight to your Square account.',
  testTokenHint:
    "Square's test-mode login only works with its test seller dashboard open (developer.squareup.com, Sandbox test accounts, Open in Square Dashboard). Or copy the sandbox access token from your app (Credentials, Sandbox) and paste it here.",
  capabilities: {
    connect: 'oauth',
    testMode: true,
    cardMachines: { level: 'full', pairing: 'code', cancel: true, tipping: true, health: true },
    refunds: 'api',
  },
  available: (environment) => !!squareApp(environment),
  missingConfig,

  authorizeUrl: (environment, state) => authorizeUrl(app(environment), state),
  exchangeCode: async (environment, code) => tokens(await obtainToken(app(environment), code)),
  refresh: async (environment, refreshToken) => tokens(await refreshAccess(app(environment), refreshToken)),
  revoke: async (environment, accessToken) => void (await revokeToken(app(environment), accessToken)),
  isRevoked: (e) => e instanceof SquareError && (e.status === 401 || e.code === 'invalid_grant'),
  locations: async (environment, accessToken) =>
    (await listLocations(app(environment), accessToken))
      .filter((l) => l.status === 'ACTIVE')
      .map((l) => ({ id: l.id, name: l.name, currency: l.currency ?? null, businessName: l.business_name ?? null })),

  startCheckout: async (a: Access, c) => checkout(await createTerminalCheckout(app(a.environment), a.token, { ...c, currency: a.currency })),
  getCheckout: async (a, id) => checkout(await getTerminalCheckout(app(a.environment), a.token, id)),
  cancelCheckout: async (a, id) => checkout(await cancelTerminalCheckout(app(a.environment), a.token, id)),
  tipOn: async (a, paymentId) => (await getPayment(app(a.environment), a.token, paymentId)).tip_money?.amount ?? 0,

  refund: async (a, r) => refund(await refundPayment(app(a.environment), a.token, { ...r, currency: a.currency })),
  getRefund: async (a, id) => refund(await getRefund(app(a.environment), a.token, id)),

  async createPairingCode(a, name, idempotencyKey) {
    if (!a.locationId) throw new SquareError('Choose which Square location this brand uses first.', 0, 'no_location');
    const dc = await createDeviceCode(app(a.environment), a.token, a.locationId, name, idempotencyKey);
    return { id: dc.id, code: dc.code, pairBy: dc.pair_by ?? null };
  },
  async checkPairingCode(a, id) {
    const dc = await getDeviceCode(app(a.environment), a.token, id);
    if (dc.status === 'PAIRED' && dc.device_id) return { status: 'paired', deviceId: dc.device_id };
    return { status: dc.status === 'EXPIRED' ? 'expired' : 'waiting' };
  },
  health: async (a, deviceId) => readHealth(await getDevice(app(a.environment), a.token, deviceId)),
  testDevices: TEST_DEVICES,

  async webhook({ url, body, headers }): Promise<ProviderEvent | null> {
    if (!(await verified(url, body, headers.get('x-square-hmacsha256-signature') ?? ''))) return null;
    const event = JSON.parse(body) as SquareEvent;
    const object = event.data?.object;
    switch (event.type) {
      case 'device.code.paired': {
        const dc = object?.device_code as { id?: string; device_id?: string } | undefined;
        if (dc?.id && dc.device_id) return { type: 'paired', codeId: dc.id, deviceId: dc.device_id };
        break;
      }
      case 'terminal.checkout.updated': {
        const c = object?.checkout as TerminalCheckout | undefined;
        if (c?.id) return { type: 'checkout', checkout: checkout(c) };
        break;
      }
      case 'refund.updated': {
        const r = object?.refund as SquareRefund | undefined;
        if (r?.id && r.status) return { type: 'refund', refund: refund(r) };
        break;
      }
      case 'oauth.authorization.revoked':
        if (event.merchant_id) return { type: 'revoked', accountId: event.merchant_id };
        break;
    }
    return { type: 'ignored', name: `${event.type} ${event.event_id ?? ''}`.trim() };
  },
};

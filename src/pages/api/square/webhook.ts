import type { APIRoute } from 'astro';
import { getDb } from '~/server/db';
import { hmacBase64, safeEqual } from '~/server/crypto';
import { squareApp } from '~/providers/payments/square/config';
import { markRevoked, tenantById } from '~/modules/payments/connections';
import { paymentByCheckout, refundUpdated, settleCheckout } from '~/modules/payments/service';
import type { TerminalCheckout } from '~/providers/payments/square/api';
import { ctxForTenant } from '~/server/context';
import { devicePaired } from '~/modules/payments/terminals';
import { notifyTruck } from '~/modules/live/notify';
import { reportProblem } from '~/modules/problems/service';

/**
 * Square's webhooks for every business (D34, D36), on the platform host: the one notification URL registered for
 * Hatch's Square app (live and sandbox). Each event is trusted only if its signature (HMAC-SHA256 of this URL plus
 * the raw body, with the subscription's signature key) checks out; it then finds its business from the object it's
 * about. Answers fast: Square retries anything that isn't a 2xx.
 */

interface SquareEvent {
  type?: string;
  merchant_id?: string;
  event_id?: string;
  data?: { type?: string; id?: string; object?: Record<string, any> };
}

async function verified(url: URL, body: string, signature: string): Promise<boolean> {
  if (!signature) return false;
  const notificationUrl = `${url.origin}${url.pathname}`;
  for (const env of ['production', 'sandbox'] as const) {
    const key = squareApp(env)?.webhookSignatureKey;
    if (key && safeEqual(await hmacBase64(key, notificationUrl + body), signature)) return true;
  }
  return false;
}

export const POST: APIRoute = async ({ request, url }) => {
  const body = await request.text();
  if (!(await verified(url, body, request.headers.get('x-square-hmacsha256-signature') ?? ''))) {
    await reportProblem(getDb(), null, 'square', 'A webhook with a bad signature was ignored');
    return new Response('Bad signature', { status: 401 });
  }
  let event: SquareEvent;
  try {
    event = JSON.parse(body) as SquareEvent;
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }
  const db = getDb();
  switch (event.type) {
    case 'device.code.paired': {
      const dc = event.data?.object?.device_code as { id?: string; device_id?: string } | undefined;
      if (dc?.id && dc.device_id) {
        const where = await devicePaired(db, dc.id, dc.device_id);
        if (where) await notifyTruck(where.tenantId, { type: 'device.changed', brandId: where.brandId });
      }
      break;
    }
    case 'terminal.checkout.updated': {
      const checkout = event.data?.object?.checkout as TerminalCheckout | undefined;
      const payment = checkout?.id ? await paymentByCheckout(db, checkout.id) : null;
      const tenant = payment ? await tenantById(db, payment.tenantId) : null;
      if (payment && tenant && checkout) await settleCheckout(ctxForTenant(db, tenant), payment, checkout);
      break;
    }
    case 'refund.updated': {
      const refund = event.data?.object?.refund as { id?: string; status?: string } | undefined;
      const where = refund?.id && refund.status ? await refundUpdated(db, refund.id, refund.status) : null;
      if (where) await notifyTruck(where.tenantId, { type: 'order.changed', brandId: where.brandId, orderId: '' });
      break;
    }
    case 'oauth.authorization.revoked':
      if (event.merchant_id) await markRevoked(db, event.merchant_id);
      break;
    default:
      // Other events aren't used.
      console.log('square: webhook', event.type, event.event_id);
  }
  return new Response('OK');
};

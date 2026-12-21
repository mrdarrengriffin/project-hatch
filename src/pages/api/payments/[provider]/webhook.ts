import type { APIRoute } from 'astro';
import { getDb } from '~/server/db';
import { ctxForTenant } from '~/server/context';
import { paymentProvider } from '~/providers/payments';
import { markRevoked, tenantById } from '~/modules/payments/connections';
import { paymentByCheckout, refundUpdated, settleCheckout } from '~/modules/payments/service';
import { devicePaired } from '~/modules/payments/terminals';
import { notifyTruck } from '~/modules/live/notify';
import { reportProblem } from '~/modules/problems/service';
import { log } from '~/server/log';

/**
 * Every business's webhooks from a payment provider (D34, D36, D49), on the platform host: the one notification URL
 * registered for Hatch's app with that provider. The provider checks the signature and says what the event was about;
 * core finds the business from the object and applies it. Answers fast: providers retry anything that isn't a 2xx.
 */
export const POST: APIRoute = async ({ request, url, params }) => {
  const provider = paymentProvider(params.provider ?? '');
  // Providers without webhooks (standalone card machines) have no address here.
  if (!provider?.webhook) return new Response('Not found', { status: 404 });
  const body = await request.text();
  let event;
  try {
    event = await provider.webhook({ url, body, headers: request.headers });
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  const db = getDb();
  if (!event) {
    await reportProblem(db, null, 'payments', `A ${provider.name} webhook with a bad signature was ignored`, undefined, 'notice');
    return new Response('Bad signature', { status: 401 });
  }
  switch (event.type) {
    case 'paired': {
      const where = await devicePaired(db, event.codeId, event.deviceId);
      if (where) await notifyTruck(where.tenantId, { type: 'device.changed', brandId: where.brandId });
      break;
    }
    case 'checkout': {
      const payment = await paymentByCheckout(db, provider.id, event.checkout.id);
      const tenant = payment ? await tenantById(db, payment.tenantId) : null;
      if (payment && tenant) await settleCheckout(ctxForTenant(db, tenant), payment, event.checkout);
      break;
    }
    case 'refund': {
      const where = await refundUpdated(db, event.refund);
      if (where) await notifyTruck(where.tenantId, { type: 'order.changed', brandId: where.brandId, orderId: '' });
      break;
    }
    case 'revoked':
      await markRevoked(db, provider, event.accountId);
      break;
    case 'ignored':
      log.info(`${provider.id}: webhook`, { event: event.name });
  }
  return new Response('OK');
};

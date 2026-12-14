import { handle } from '@astrojs/cloudflare/handler';
import { getDb } from './server/db';
import { connectKds } from './server/kds/notify';
import { expireStalePendingOrders } from './server/orders/orders';
import { DEV_FALLBACK_TENANT } from './server/config';
import { findTenantBySlug, tenantSlugFromHost } from './server/tenant';

export { TruckHub } from './server/kds/truck-hub';

const KDS_SOCKET_PATH = '/api/kds/ws';

const worker: ExportedHandler<Env> = {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    // WebSocket upgrades bypass Astro so the 101 response reaches the client untouched.
    if (url.pathname === KDS_SOCKET_PATH) {
      const slug = tenantSlugFromHost(url.hostname, DEV_FALLBACK_TENANT);
      const tenant = slug ? await findTenantBySlug(getDb(), slug) : null;
      if (!tenant) return new Response('Unknown truck', { status: 404 });
      // TODO: require a staff session once auth lands.
      return connectKds(tenant.id, request);
    }
    return handle(request, env, ctx);
  },

  async scheduled(_controller, _env, ctx): Promise<void> {
    ctx.waitUntil(
      expireStalePendingOrders(getDb()).then((count) => {
        if (count) console.log(`Expired ${count} stale pending orders`);
      }),
    );
  },
};

export default worker;

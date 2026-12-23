import { handle } from '@astrojs/cloudflare/handler';
import { getDb } from '~/server/db';
import { connectScreen } from '~/modules/live/notify';
import { redeemKdsTicket } from '~/modules/live/ticket';
import { runScheduledJobs } from '~/modules/jobs/service';
import { DEV_FALLBACK_TENANT } from '~/server/config';
import { withoutClaimedAddress } from '~/server/forwarded';
import { findTenantBySlug, tenantSlugFromHost } from '~/modules/tenancy/service';

export { TruckHub } from '~/modules/live/truck-hub';

const KDS_SOCKET_PATH = '/api/kds/ws';
/** Public: kiosks (and admin/stock pages) hear only `menu.changed`, never order data. */
const MENU_SOCKET_PATH = '/api/menu/ws';

const worker: ExportedHandler<Env> = {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    // WebSocket upgrades bypass Astro so the 101 response reaches the client untouched.
    if (url.pathname === KDS_SOCKET_PATH || url.pathname === MENU_SOCKET_PATH) {
      const slug = tenantSlugFromHost(url.hostname, DEV_FALLBACK_TENANT);
      const tenant = slug ? await findTenantBySlug(getDb(), slug) : null;
      if (!tenant) return new Response('Unknown truck', { status: 404 });
      if (url.pathname === MENU_SOCKET_PATH) return connectScreen(tenant.id, request, 'menu');
      const deviceId = await redeemKdsTicket(url.searchParams.get('ticket'), tenant.id);
      if (!deviceId) {
        return new Response('Sign in required', { status: 401 });
      }
      return connectScreen(tenant.id, request, 'kds', deviceId);
    }
    // Only the dev server has a tunnel in front of it to believe.
    return handle(import.meta.env.DEV ? request : withoutClaimedAddress(request), env, ctx);
  },

  async scheduled(_controller, _env, ctx): Promise<void> {
    // Every 5 minutes (`cloudflare.config.ts`); the jobs and how each went are listed in the Console (issue #12).
    ctx.waitUntil(runScheduledJobs(getDb()));
  },
};

export default worker;

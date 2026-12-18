import { handle } from '@astrojs/cloudflare/handler';
import { getDb } from '~/server/db';
import { purgeOldLoginFailures } from '~/server/auth/auth';
import { connectScreen } from '~/modules/live/notify';
import { redeemKdsTicket } from '~/modules/live/ticket';
import { expireStaleOpenOrders } from '~/modules/orders/service';
import { closeStaleSessions } from '~/modules/sessions/service';
import { expirePendingDevices } from '~/modules/devices/service';
import { refreshDueConnections } from '~/modules/payments/connections';
import { syncAllPendingRefunds } from '~/modules/payments/service';
import { syncAllTerminalHealth } from '~/modules/payments/terminals';
import { markCronRun } from '~/modules/problems/heartbeat';
import { purgeOldProblems, reportProblem } from '~/modules/problems/service';
import { discardStaleResults, fillAiCosts } from '~/modules/ai/photos/service';
import { DEV_FALLBACK_TENANT } from '~/server/config';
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
      if (!(await redeemKdsTicket(url.searchParams.get('ticket'), tenant.id))) {
        return new Response('Sign in required', { status: 401 });
      }
      return connectScreen(tenant.id, request, 'kds');
    }
    return handle(request, env, ctx);
  },

  async scheduled(_controller, _env, ctx): Promise<void> {
    const db = getDb();
    // Each job on its own: one failing is kept for the Console's health board (issue #12) and doesn't stop the rest.
    const job = (name: string, run: () => Promise<unknown>) =>
      run().catch((err) => reportProblem(db, null, 'cron', `Scheduled job "${name}" failed`, err));
    ctx.waitUntil(
      Promise.all([
        markCronRun(),
        job('expire unpaid orders', () =>
          expireStaleOpenOrders(db).then((count) => {
            if (count) console.log(`Expired ${count} unpaid orders`);
          }),
        ),
        job('close sessions', () =>
          closeStaleSessions(db).then((count) => {
            if (count) console.log(`Closed ${count} sessions left open`);
          }),
        ),
        job('expire pending devices', () => expirePendingDevices(db)),
        // Square tokens last 30 days; refresh weekly so they never lapse (D34).
        job('refresh Square', () =>
          refreshDueConnections(db).then((count) => {
            if (count) console.log(`Refreshed ${count} Square connections`);
          }),
        ),
        // Card refunds Square's webhook didn't settle (D38).
        job('settle refunds', () =>
          syncAllPendingRefunds(db).then((count) => {
            if (count) console.log(`Settled ${count} pending refunds`);
          }),
        ),
        job('card machine health', () => syncAllTerminalHealth(db)),
        job('clear old sign-in failures', () => purgeOldLoginFailures(db)),
        job('clear old problems', () => purgeOldProblems(db)),
        // AI menu photos: costs from the gateway's logs, and results nobody chose.
        job('AI costs', () => fillAiCosts(db)),
        job('discard unchosen AI photos', () => discardStaleResults(db)),
      ]),
    );
  },
};

export default worker;

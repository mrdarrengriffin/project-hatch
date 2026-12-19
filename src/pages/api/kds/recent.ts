import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { currentBrand } from '~/modules/tenancy/service';
import { recentSession } from '~/modules/sessions/service';
import { listSessionOrders } from '~/modules/orders/service';
import { syncPendingRefunds } from '~/modules/payments/service';

const CHANNELS: Record<string, string> = { kiosk: 'Kiosk', qr: 'QR', web: 'Online', staff: 'Staff' };

/**
 * The KDS's Recent orders (staff): every order in this trading session, or the last one until the next opens,
 * finished ones included, so a customer who comes back can be refunded or have a receipt reprinted (D39).
 */
export const GET: APIRoute = async ({ locals }) => {
  const ctx = ctxFrom(locals);
  const brand = await currentBrand(ctx);
  const session = await recentSession(ctx, brand.id);
  let rows = session ? await listSessionOrders(ctx, session.id) : [];
  // Pending card refunds: check with the card provider in case its notification was missed, then show the fresh state.
  const pending = rows.filter((r) => r.refundPending).map((r) => r.order.id);
  if (pending.length && session && (await syncPendingRefunds(ctx, pending))) rows = await listSessionOrders(ctx, session.id);
  return Response.json(
    {
      session: session ? { openedAt: session.openedAt.getTime(), closedAt: session.closedAt?.getTime() ?? null, state: session.state } : null,
      orders: rows.map(({ order, status, refundPending, tender }) => ({
        id: order.id,
        number: order.number,
        customerName: order.customerName,
        channel: CHANNELS[order.channel] ?? order.channel,
        placedAt: order.placedAt?.getTime() ?? null,
        totalPence: order.totalPence,
        paymentState: order.paymentState,
        tender,
        statusName: status?.name ?? '',
        statusColour: status?.colour ?? '#888',
        closed: !!status?.closed,
        refundPending,
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

import type { APIRoute } from 'astro';
import { getDb } from '../../../server/db';
import { listOpenOrders, listStatuses } from '../../../server/orders/orders';

/** Full list of open orders: loaded by the KDS on every (re)connect and after each event. */
export const GET: APIRoute = async ({ locals }) => {
  const db = getDb();
  const [rows, statuses] = await Promise.all([listOpenOrders(db, locals.tenant.id), listStatuses(db, locals.tenant.id)]);
  return Response.json(
    {
      statuses: statuses.map((s) => ({ id: s.id, name: s.name, colour: s.colour, isClosed: s.isClosed })),
      orders: rows.map(({ order }) => ({
        id: order.id,
        number: order.number,
        statusId: order.statusId,
        paidAt: order.paidAt?.getTime() ?? null,
        lines: order.snapshot.lines.map((l) => ({
          name: l.name,
          quantity: l.quantity,
          options: l.options.map((o) => o.name),
        })),
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

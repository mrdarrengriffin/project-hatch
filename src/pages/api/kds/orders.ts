import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { listReasons } from '~/modules/orders/adjustments';
import { listKitchenOrders, listStatuses } from '~/modules/orders/service';
import { orderingState } from '~/modules/sessions/service';
import { getSettings } from '~/modules/settings/service';
import { kdsSettings, orderingSettings } from '~/modules/settings/groups';
import { listLocations, resolveBrand } from '~/modules/tenancy/service';

/**
 * Everything one brand's KDS shows: tickets, statuses, ordering state, reasons and settings. Loaded on every
 * (re)connect and after each event, so the screen is always the server's truth.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  const ctx = ctxFrom(locals);
  const brand = await resolveBrand(ctx, url.searchParams.get('brand'));
  const ordering = await orderingState(ctx, brand.id);
  const chain = { brandId: brand.id, locationId: ordering.session?.locationId };
  const [kds, orderingCfg, statuses, reasons, locations] = await Promise.all([
    getSettings(ctx, kdsSettings, chain),
    getSettings(ctx, orderingSettings, chain),
    listStatuses(ctx),
    listReasons(ctx),
    listLocations(ctx, { activeOnly: true }),
  ]);
  const tickets = await listKitchenOrders(ctx, brand.id, kds.hideClosedAfterSeconds);
  return Response.json(
    {
      brand: { id: brand.id, name: brand.name },
      settings: { sounds: kds.sounds, showPrices: kds.showPrices, pauseMinutes: orderingCfg.pauseMinutes },
      ordering: {
        state: ordering.state,
        pausedUntil: ordering.pausedUntil?.getTime() ?? null,
        locationId: ordering.session?.locationId ?? null,
      },
      locations: locations.map((l) => ({ id: l.id, name: l.name })),
      statuses: statuses.map((s) => ({ id: s.id, name: s.name, colour: s.colour, closed: s.closed, alerting: s.alerting })),
      reasons: reasons.filter((r) => r.kind === 'void' || r.kind === 'comp').map((r) => ({ id: r.id, kind: r.kind, label: r.label })),
      orders: tickets.map(({ order, lines }) => ({
        id: order.id,
        number: order.number,
        statusId: order.statusId,
        paymentState: order.paymentState,
        totalPence: order.totalPence,
        customerName: order.customerName,
        placedAt: order.placedAt?.getTime() ?? null,
        lines: lines.map((l) => ({
          id: l.id,
          name: l.variationName ? `${l.itemName} (${l.variationName})` : l.itemName,
          quantity: l.quantity,
          done: !!l.doneAt,
          modifiers: l.modifiers.map((m) => m.name),
          allergens: l.allergens,
        })),
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { paymentsMode } from '~/server/config';
import type { TicketData } from '~/client/kds/ticket';
import { listStock } from '~/modules/inventory/service';
import { formatQuantity } from '~/modules/inventory/stock';
import { listReasons } from '~/modules/orders/adjustments';
import { listKitchenOrders, listRecentFailedOrders, listStatuses } from '~/modules/orders/service';
import { orderingState } from '~/modules/sessions/service';
import { getSettings } from '~/modules/settings/service';
import { kdsSettings, orderingSettings, paymentSettings } from '~/modules/settings/groups';
import { listLocations, currentBrand } from '~/modules/tenancy/service';
import { isOnline, listDevices, listKiosks, listPending } from '~/modules/devices/service';
import { printerKey, waitingJobs } from '~/modules/printing/service';
import { activeEnvironment } from '~/modules/payments/connections';
import { canTakeCard, listTerminals } from '~/modules/payments/terminals';
import { healthProblem } from '~/providers/payments/square/device-health';
import { TEST_DEVICES } from '~/providers/payments/square/test-devices';
import { statusProblem } from '~/providers/printers/star/cloudprnt';

const CHANNELS: Record<string, string> = { kiosk: 'Kiosk', qr: 'Click & Collect', web: 'Click & Collect', staff: 'Staff' };
const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

export interface KdsNotification {
  id: string;
  kind: 'warn' | 'bad';
  title: string;
  text: string;
}

/**
 * Everything one brand's KDS shows: tickets (in `TicketData`'s shape, for `ticketHtml`), statuses, ordering
 * state, reasons, settings and notifications. Loaded on every (re)connect and after each event, so the screen is
 * always the server's truth.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  const ctx = ctxFrom(locals);
  const brand = await currentBrand(ctx);
  const ordering = await orderingState(ctx, brand.id);
  const chain = { brandId: brand.id, locationId: ordering.session?.locationId };
  const [kds, orderingCfg, statuses, reasons, locations, stock, failed, pending, kiosks, printers, key] = await Promise.all([
    getSettings(ctx, kdsSettings, chain),
    getSettings(ctx, orderingSettings, chain),
    listStatuses(ctx),
    listReasons(ctx),
    listLocations(ctx, { activeOnly: true }),
    listStock(ctx, brand.id),
    listRecentFailedOrders(ctx, brand.id, Date.now() - 60 * 60_000),
    listPending(ctx),
    listKiosks(ctx, brand.id),
    listDevices(ctx, brand.id, 'printer'),
    printerKey(ctx),
  ]);
  const queued = await waitingJobs(ctx, printers.map((p) => p.id));
  const [terminals, mode, pay] = await Promise.all([listTerminals(ctx), activeEnvironment(ctx), getSettings(ctx, paymentSettings, chain)]);
  const byKiosk = new Map(terminals.filter((t) => t.kioskId).map((t) => [t.kioskId!, t]));
  // A business that has never set up a card machine and takes cash is cash only: no nagging (D40).
  const usesCard = terminals.some((t) => t.status === 'active');
  const tickets = await listKitchenOrders(ctx, brand.id, kds.hideClosedAfterSeconds);

  const orders: TicketData[] = tickets.map(({ order, status, lines }) => ({
    id: order.id,
    number: order.number,
    customerName: order.customerName,
    channel: CHANNELS[order.channel] ?? order.channel,
    statusName: status?.name ?? 'New',
    statusColour: status?.colour ?? '#64748b',
    alerting: !!status?.alerting,
    closed: !!status?.closed,
    paymentState: order.paymentState,
    totalPence: order.totalPence,
    placedAt: order.placedAt?.getTime() ?? null,
    collectAt: null,
    lines: lines.map((l) => ({
      id: l.id,
      name: l.variationName ? `${l.itemName} (${l.variationName})` : l.itemName,
      quantity: l.quantity,
      done: !!l.doneAt,
      pricePence: l.linePence,
      modifiers: l.modifiers.map((m) => ({ list: m.listName, name: m.name })),
    })),
  }));

  const notifications: KdsNotification[] = [
    ...stock
      .filter((s) => s.quantity !== null && s.lowStockAt !== null && s.quantity <= s.lowStockAt)
      .map((s) => ({
        id: `stock-${s.ingredientId}-${s.quantity}`,
        kind: 'warn' as const,
        title: s.quantity! <= 0 ? 'Out of stock' : 'Low stock',
        text: `${formatQuantity(Math.max(0, s.quantity!), s.unit)} ${s.name.toLowerCase()} left`,
      })),
    ...failed.map((f) => ({
      id: `failed-${f.id}`,
      kind: 'bad' as const,
      title: `Failed payment · ${clock(f.createdAt)}`,
      text: `${CHANNELS[f.channel] ?? f.channel} card payment of £${(f.totalPence / 100).toFixed(2)} didn't go through (order not sent)`,
    })),
    // Kiosks that can't take card right now (D40): the kiosk shows cash only, or no payments at all.
    ...(paymentsMode() === 'simulated'
      ? []
      : kiosks
          .filter((k) => k.status === 'active' && !canTakeCard(byKiosk.get(k.id)) && (usesCard || !pay.cashAccepted))
          .map((k) => {
            const t = byKiosk.get(k.id);
            const why = !t ? 'No card machine assigned' : t.status !== 'active' ? `${t.name} is still pairing` : t.info?.paused ? `Card paused on ${t.name}` : `${t.name} is disconnected`;
            return pay.cashAccepted
              ? { id: `kiosk-card-${k.id}-${why}`, kind: 'warn' as const, title: `Kiosk · ${k.name}`, text: `${why}: cash only.` }
              : { id: `kiosk-card-${k.id}-${why}`, kind: 'bad' as const, title: `Kiosk · ${k.name}`, text: `${why}: it can't take payments.` };
          })),
    // Card machine health from Square (battery, needs attention; disconnected spares). An assigned one that's
    // disconnected is already said on its kiosk.
    ...terminals
      .filter((t) => t.status === 'active' && healthProblem(t.info?.health) && !(t.kioskId && t.info?.health?.status === 'offline'))
      .map((t) => {
        const p = healthProblem(t.info?.health)!;
        return { id: `terminal-${t.id}-${p.text}`, kind: p.kind, title: `Card machine · ${t.name}`, text: p.text };
      }),
    // Printer problems the printer reports itself (paper out, cover open), while it's in use.
    ...printers
      .filter((p) => p.status === 'active' && statusProblem(p.info?.status))
      .map((p) => ({ id: `printer-${p.id}-${p.info?.status}`, kind: 'bad' as const, title: `Printer · ${p.name}`, text: statusProblem(p.info?.status)! })),
  ];

  return Response.json(
    {
      brand: { id: brand.id, name: brand.name, slug: brand.slug },
      settings: {
        sounds: kds.sounds,
        showPrices: kds.showPrices,
        tabs: kds.tabs,
        compactTickets: kds.compactTickets,
        autoPrint: kds.autoPrint,
        pauseMinutes: orderingCfg.pauseMinutes,
      },
      ordering: {
        state: ordering.state,
        pausedUntil: ordering.pausedUntil?.getTime() ?? null,
        locationId: ordering.session?.locationId ?? null,
      },
      locations: locations.map((l) => ({ id: l.id, name: l.name })),
      statuses: statuses.map((s) => ({ id: s.id, name: s.name, colour: s.colour, closed: s.closed, alerting: s.alerting })),
      reasons: reasons.filter((r) => r.kind !== 'waste').map((r) => ({ id: r.id, kind: r.kind, label: r.label })),
      notifications,
      devices: {
        pending: pending.map((d) => ({ id: d.id, kind: d.kind, name: d.name, code: d.pairingCode })),
        // Card machines follow the business's Square mode (D36): real Terminals live, simulated ones in test mode.
        squareMode: mode === 'sandbox' ? 'test' : 'live',
        testDevices: mode === 'sandbox' ? TEST_DEVICES.map((t) => ({ id: t.id, name: t.name })) : [],
        kiosks: kiosks.map((d) => ({
          id: d.id,
          name: d.name,
          status: d.status,
          online: isOnline(d),
          lastSeenAt: d.lastSeenAt?.getTime() ?? null,
          terminalId: byKiosk.get(d.id)?.id ?? null,
        })),
        cashAccepted: pay.cashAccepted,
        terminals: terminals.map((t) => ({
          id: t.id,
          name: t.name,
          kioskId: t.kioskId,
          paired: t.status === 'active',
          paused: !!t.info?.paused,
          code: t.pairingCode,
          pairBy: t.info?.pairBy ?? null,
          health: t.info?.health ?? null,
          problem: healthProblem(t.info?.health)?.text ?? null,
        })),
        printers: printers.map((d) => ({
          id: d.id,
          name: d.name,
          status: d.status,
          online: isOnline(d),
          lastSeenAt: d.lastSeenAt?.getTime() ?? null,
          model: d.info?.clientType ?? null,
          problem: statusProblem(d.info?.status),
          queued: queued.get(d.id) ?? 0,
        })),
        // Where printers are pointed (CloudPRNT). On a phone or laptop address staff swap the host for one the
        // printer can reach.
        printerUrl: `${url.origin}/api/cloudprnt/${key}`,
      },
      orders,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

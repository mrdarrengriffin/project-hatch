import { kitchenSlots, laterOrders, laterWarnings, slotWarnings } from '~/modules/slots/kitchen';
import { slotsOn } from '~/modules/slots/offer';
import { isUpcoming } from '~/modules/slots/plan';
import type { APIRoute } from 'astro';
import { businessToday } from '~/modules/settings/service';
import { ctxFrom } from '~/server/context';
import type { TicketData } from '~/client/kds/ticket';
import type { KitchenAlert } from '~/client/kds/alerts';
import { kitchenAlerts } from '~/modules/notifications/service';
import { listStock } from '~/modules/inventory/service';
import { formatQuantity } from '~/modules/inventory/stock';
import { listReasons } from '~/modules/orders/adjustments';
import { listKitchenOrders, listRecentFailedOrders, listStatuses, refundFlags } from '~/modules/orders/service';
import { phonesWaiting } from '~/modules/orders/phone';
import { orderingState } from '~/modules/sessions/service';
import { getSettings } from '~/modules/settings/service';
import { accessSettings, kdsSettings, kioskSettings, orderingSettings, paymentSettings } from '~/modules/settings/groups';
import { listLocations, currentBrand } from '~/modules/tenancy/service';
import { isOnline, listDevices, listKiosks, listPairing, listPending, midOrder, ordersByKiosk, PAIR_TTL_MS } from '~/modules/devices/service';
import { kioskState, printerState, terminalState } from '~/modules/devices/health';
import { kioskDetails, printerDetails } from '~/modules/devices/describe';
import { printStats, waitingJobs } from '~/modules/printing/service';
import { activeEnvironment, brandProvider, inTestMode } from '~/modules/payments/connections';
import { cardMachineMakes } from '~/modules/payments/terminals';
import { paymentProvider } from '~/providers/payments';
import { currentNotice } from '~/modules/platform/service';
import { canTakeCard, cardSimulated, listTerminals } from '~/modules/payments/terminals';
import { KDS_CHANNEL_TABS } from '~/modules/orders/channels';
const kdsTab = (c: string) => KDS_CHANNEL_TABS[c as keyof typeof KDS_CHANNEL_TABS] ?? c;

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
export const GET: APIRoute = async ({ locals }) => {
  const ctx = ctxFrom(locals);
  const brand = await currentBrand(ctx);
  const ordering = await orderingState(ctx, brand.id);
  const chain = { brandId: brand.id, locationId: ordering.session?.locationId };
  const [kds, kioskCfg, orderingCfg, statuses, reasons, locations, stock, failed, pending, kiosks, printers] = await Promise.all([
    getSettings(ctx, kdsSettings, chain),
    getSettings(ctx, kioskSettings, chain),
    getSettings(ctx, orderingSettings, chain),
    listStatuses(ctx),
    listReasons(ctx),
    listLocations(ctx, { activeOnly: true }),
    listStock(ctx, brand.id),
    listRecentFailedOrders(ctx, brand.id, Date.now() - 60 * 60_000),
    listPending(ctx),
    listKiosks(ctx, brand.id),
    listDevices(ctx, brand.id, 'printer'),
  ]);
  const printerIds = printers.map((p) => p.id);
  const [queued, printed, kioskOrders, terminals, mode, pay, screens, pairing, access, unopened] = await Promise.all([
    waitingJobs(ctx, printerIds),
    printStats(ctx, printerIds, new Date(Date.now() - 24 * 3600_000)),
    businessToday(ctx).then((today) => ordersByKiosk(ctx, today)),
    listTerminals(ctx),
    activeEnvironment(ctx),
    getSettings(ctx, paymentSettings, chain),
    listDevices(ctx, brand.id, 'kds'),
    listPairing(ctx),
    getSettings(ctx, accessSettings),
    phonesWaiting(ctx, ordering),
  ]);
  // Devices are expected on while trading (D41): one switched off after closing isn't a problem.
  const trading = { trading: ordering.state !== 'closed' };
  const byKiosk = new Map(terminals.filter((t) => t.kioskId).map((t) => [t.kioskId!, t]));
  // A business that has never set up a card machine and takes cash is cash only: no nagging (D40).
  const usesCard = terminals.some((t) => t.status === 'active');
  const tickets = await listKitchenOrders(ctx, brand.id, kds.hideClosedAfterSeconds);
  const [refundsByOrder, testMode, provider, notice] = await Promise.all([
    refundFlags(ctx, tickets.map((t) => t.order.id)),
    inTestMode(ctx),
    brandProvider(ctx, brand.id),
    currentNotice(ctx.db),
  ]);
  const [cardMakes, alerts] = await Promise.all([
    cardMachineMakes(ctx, provider),
    // This session's device trouble; the last 12 hours' when nothing is open.
    kitchenAlerts(ctx, brand.id, ordering.session?.openedAt ?? new Date(Date.now() - 12 * 3600_000)),
  ]);

  // Orders booked for later (#58) wait in Upcoming until it's time to start them.
  const now = Date.now();
  const [slots, slotted, ahead] = await Promise.all([kitchenSlots(ctx, brand.id, ordering, tickets, now), slotsOn(ctx), laterOrders(ctx, brand.id, now)]);
  const later = new Set(tickets.filter((t) => isUpcoming(t.order, now)).map((t) => t.order.id));
  const nextJoin = Math.min(...tickets.filter((t) => later.has(t.order.id)).map((t) => t.order.queueAt!.getTime()));

  const ticketData = ({ order, status, lines }: (typeof tickets)[number]): TicketData => ({
    id: order.id,
    number: order.number,
    customerName: order.customerName,
    channel: kdsTab(order.channel),
    statusName: status?.name ?? 'New',
    statusColour: status?.colour ?? '#64748b',
    alerting: !!status?.alerting,
    closed: !!status?.closed,
    paymentState: order.paymentState,
    totalPence: order.totalPence,
    placedAt: order.placedAt?.getTime() ?? null,
    statusAt: order.statusChangedAt?.getTime() ?? null,
    collectAt: order.collectAt?.getTime() ?? null,
    queueAt: order.queueAt?.getTime() ?? null,
    refund: refundsByOrder.get(order.id) ?? null,
    lines: lines.map((l) => ({
      id: l.id,
      name: l.variationName ? `${l.itemName} (${l.variationName})` : l.itemName,
      quantity: l.quantity,
      done: !!l.doneAt,
      pricePence: l.linePence,
      modifiers: l.modifiers.map((m) => ({ list: m.listName, name: m.name, pricePence: m.pricePence, isDefault: m.isDefault })),
    })),
  });
  const all = tickets.map(ticketData);

  const droppedOut = (t?: (typeof terminals)[number]) => t?.status === 'active' && !t.info?.paused;
  const notifications: KdsNotification[] = [
    ...[...slotWarnings(slots, now), ...laterWarnings(ahead)].map((w) => ({ id: w.id, kind: 'bad' as const, title: w.title, text: w.text })),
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
      text: `${kdsTab(f.channel)} card payment of £${(f.totalPence / 100).toFixed(2)} didn't go through (order not sent)`,
    })),
    // Kiosks set up so they can't take card (D40): cash only, or no payments at all. A card machine that has dropped out
    // is an alert (#45).
    ...((await cardSimulated(ctx))
      ? []
      : kiosks
          .filter((k) => k.status === 'active' && !canTakeCard(byKiosk.get(k.id)) && !droppedOut(byKiosk.get(k.id)) && (usesCard || !pay.cashAccepted))
          .map((k) => {
            const t = byKiosk.get(k.id);
            const why = !t ? 'No card machine assigned' : t.status !== 'active' ? `${t.name} is still pairing` : `Card paused on ${t.name}`;
            return pay.cashAccepted
              ? { id: `kiosk-card-${k.id}-${why}`, kind: 'warn' as const, title: `Kiosk · ${k.name}`, text: `${why}: cash only.` }
              : { id: `kiosk-card-${k.id}-${why}`, kind: 'bad' as const, title: `Kiosk · ${k.name}`, text: `${why}: it can't take payments.` };
          })),
  ];

  return Response.json(
    {
      brand: { id: brand.id, name: brand.name, slug: brand.slug },
      // Test mode (D44): the card provider's test account, no real payments; the KDS shows a banner.
      testMode,
      // The platform's notice (issue #12), set in the Console. The KDS loads this at least every two minutes.
      notice,
      settings: {
        sounds: kds.sounds,
        showPrices: kds.showPrices,
        tabs: kds.tabs,
        compactTickets: kds.compactTickets,
        autoPrint: kds.autoPrint,
        pauseMinutes: orderingCfg.pauseMinutes,
        // Day or night (D47); automatic uses the kiosk's night times.
        theme: { setting: kds.theme, nightFrom: kioskCfg.nightFrom, dayFrom: kioskCfg.dayFrom },
        lateAfterMinutes: kds.lateAfterMinutes,
      },
      // What this KDS may do with orders, set in Staff and access (D43).
      rules: { cancel: access.kdsCancel, refund: access.kdsRefund, comp: access.kdsComp, refundPin: access.kdsRefundPin, screenPin: !!access.kdsPinHash },
      ordering: {
        state: ordering.state,
        // Kiosks can order but phones can't until someone opens: the bar offers "Open ordering".
        phonesWaiting: unopened,
        // With time slots phones book from the opening hours, but the truck itself still has to open.
        notOpened: !!slotted && ordering.state === 'open' && !ordering.session,
        pausedUntil: ordering.pausedUntil?.getTime() ?? null,
        locationId: ordering.session?.locationId ?? null,
        // Paused or closed, but a customer is still ordering here: it takes effect when they finish (D42).
        finishing: ordering.state === 'open' ? [] : kiosks.filter((k) => k.status === 'active' && isOnline(k) && midOrder(k.info?.report)).map((k) => k.name),
        // The busy switch (#8): the busy message shows on the kiosk.
        busy: orderingCfg.busyStatus === 'busy',
      },
      locations: locations.map((l) => ({ id: l.id, name: l.name })),
      statuses: statuses.map((s) => ({ id: s.id, name: s.name, colour: s.colour, closed: s.closed, alerting: s.alerting })),
      reasons: reasons.filter((r) => r.kind !== 'waste').map((r) => ({ id: r.id, kind: r.kind, label: r.label })),
      notifications,
      // What's wrong with a device, or was earlier (#45): pops up, then stays in the bell's list.
      alerts: alerts.map(
        (a): KitchenAlert => ({
          id: a.id,
          device: a.deviceKind,
          name: a.deviceName,
          level: a.level,
          what: a.what,
          detail: a.detail,
          startedAt: a.startedAt.getTime(),
          endedAt: a.endedAt?.getTime() ?? null,
          fixed: a.endReason === 'fixed',
          times: a.times,
          seen: !!a.kdsSeenAt,
        }),
      ),
      devices: {
        pending: pending.map((d) => ({ id: d.id, kind: d.kind, name: d.name, code: d.pairingCode })),
        // Codes staff opened for a new kiosk or KDS to type (D43).
        pairing: pairing.map((d) => ({ id: d.id, kind: d.kind, name: d.name, code: d.pairingCode, pairBy: d.createdAt.getTime() + PAIR_TTL_MS })),
        screens: screens.map((d) => ({ id: d.id, name: d.name, online: isOnline(d), lastSeenAt: d.lastSeenAt?.getTime() ?? null, self: d.id === ctx.device?.id })),
        // Card machines follow the business's mode (D36): real ones live, the provider's simulated ones in test mode.
        testMode: mode === 'sandbox',
        // Where new card machines can come from (D49): a code to pair, a test machine to choose, or just added.
        cardMakes,
        kiosks: kiosks.map((d) => ({
          id: d.id,
          name: d.name,
          status: d.status,
          online: isOnline(d),
          lastSeenAt: d.lastSeenAt?.getTime() ?? null,
          terminalId: byKiosk.get(d.id)?.id ?? null,
          state: kioskState(d, trading),
          details: kioskDetails(d, kioskOrders.get(d.id)),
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
          provider: t.info?.provider ?? 'square',
          // Its provider reports battery and connection (Check now asks it).
          reportsHealth: !!paymentProvider(t.info?.provider ?? 'square')?.capabilities.cardMachines?.health,
          health: t.info?.health ?? null,
          state: terminalState(t),
        })),
        printers: printers.map((d) => ({
          id: d.id,
          name: d.name,
          status: d.status,
          online: isOnline(d),
          lastSeenAt: d.lastSeenAt?.getTime() ?? null,
          state: printerState(d, trading),
          details: printerDetails(d, printed.get(d.id), queued.get(d.id)),
          queued: queued.get(d.id) ?? 0,
        })),
      },
      orders: all.filter((o) => !later.has(o.id)),
      upcoming: all.filter((o) => later.has(o.id)),
      // Booked for later days, and the switch for taking more.
      later: { offered: ahead.offered, stopped: ahead.stopped, days: ahead.days.map((d) => ({ id: d.id, day: d.day, place: d.place, times: d.times, orders: d.orders.map(ticketData) })) },
      slots,
      // How long until the next one joins the queue: the display loads again then.
      nextJoinMs: Number.isFinite(nextJoin) ? nextJoin - now : null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

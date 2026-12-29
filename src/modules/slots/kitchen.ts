import { and, eq, gt } from 'drizzle-orm';
import { orderEvents, orders, slotBookings, slotChanges } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { waitUntil } from 'cloudflare:workers';
import { tellMoved } from '~/modules/alerts/service';
import { notifyTruck } from '~/modules/live/notify';
import { eventValues, getTicket, listKitchenOrders, listLaterOrders, listStatuses, PLACED_STATES, type Ticket } from '~/modules/orders/service';
import { orderingState, type OrderingState } from '~/modules/sessions/service';
import { businessToday, getOverrides, getSettings, saveOverrides } from '~/modules/settings/service';
import { slotSettings } from '~/modules/settings/groups';
import { currentBrand, listLocations } from '~/modules/tenancy/service';
import { slotDay } from './label';
import { dayAt, portionsIn, slotOffer, slotsOn } from './offer';
import { isUpcoming, planOrder, queueAt } from './plan';
import { rulesFrom } from './settings';

/** The kitchen's side of time slots (#58, D85), for the kitchen display and the admin alike (D86). */

export interface KitchenTime {
  start: number;
  /** Portions (or orders) taken, and the most it takes: 0 when staff closed it. */
  used: number;
  limit: number;
  /** Orders for this time already in the queue. */
  cooking: number;
  /** Food made now for a later order that didn't fit in its own time. */
  spread: { number: number | null; name: string; portions: number; at: number }[];
  /** Taken by kiosk orders. */
  walkUps: number;
}

export interface KitchenSlots {
  lengthMinutes: number;
  /** Times can be closed and changed: false when they only show because orders are left from before. */
  editable: boolean;
  times: KitchenTime[];
  /** Booked orders to be collected somewhere other than where the truck opened. */
  elsewhere: { count: number; name: string } | null;
  /** Orders are booked but nobody has opened ordering: how many, and when the first should be started. */
  unopened: { count: number; startBy: number } | null;
}

/** Today's times still to come, with what's in each. Null when the business doesn't use them and nothing is booked. */
export async function kitchenSlots(ctx: Ctx, brandId: string, state: OrderingState, tickets: readonly Ticket[], now = Date.now()): Promise<KitchenSlots | null> {
  const booked = tickets.filter((t) => t.order.collectAt && !t.status?.closed);
  const upcoming = booked.filter((t) => isUpcoming(t.order, now));
  const on = await slotsOn(ctx);
  if (!on && !upcoming.length) return null;
  const settings = on ?? (await getSettings(ctx, slotSettings));
  const editable = !!on && state.state !== 'closed';
  const offer = editable ? await slotOffer(ctx, settings, brandId, state.session, 0, now) : null;
  const rows = await ctx.db
    .select({ orderId: slotBookings.orderId, start: slotBookings.startsAt, portions: slotBookings.portions, locationId: slotBookings.locationId, at: orders.collectAt, number: orders.number, name: orders.customerName })
    .from(slotBookings)
    .innerJoin(orders, eq(slotBookings.orderId, orders.id))
    .where(and(eq(slotBookings.tenantId, ctx.tenantId), eq(slotBookings.brandId, brandId), gt(slotBookings.startsAt, now)));
  const offered = new Set(offer?.state.starts.filter((s) => s > now));
  const starts = [...new Set([...offered, ...upcoming.map((t) => t.order.collectAt!.getTime())])].sort((a, b) => a - b);
  const times = starts.map((start): KitchenTime => {
    const here = rows.filter((r) => r.start === start && (!offered.has(start) || r.locationId === offer!.place!.locationId));
    return {
      start,
      used: here.reduce((n, r) => n + r.portions, 0),
      limit: offer?.state.limits?.get(start) ?? settings.limit,
      cooking: booked.filter((t) => t.order.collectAt!.getTime() === start && !isUpcoming(t.order, now)).length,
      spread: here.filter((r) => r.at && r.at.getTime() !== start).map((r) => ({ number: r.number, name: r.name, portions: r.portions, at: r.at!.getTime() })),
      walkUps: here.filter((r) => !r.at).reduce((n, r) => n + r.portions, 0),
    };
  });
  const session = state.session;
  const away = session?.locationId ? upcoming.filter((t) => t.order.locationId && t.order.locationId !== session.locationId) : [];
  const unopened = !session && state.state === 'open' && booked.length > 0;
  return {
    lengthMinutes: Number(settings.lengthMinutes),
    editable,
    times,
    elsewhere: away.length ? { count: away.length, name: (await listLocations(ctx)).find((l) => l.id === away[0]!.order.locationId)?.name ?? 'another location' } : null,
    unopened: unopened ? { count: booked.length, startBy: Math.min(...booked.map((t) => t.order.queueAt?.getTime() ?? now)) } : null,
  };
}

/** A later day with orders booked (#58): one for each place. */
export interface LaterKitchenDay {
  /** The trading day and the place, as one key. */
  id: string;
  day: string;
  place: string;
  /** All that day's times, for moving an order. */
  times: KitchenTime[];
  /** Orders whose time is now outside the opening hours there: a closed day added since, or hours changed. */
  shut: number;
  orders: Ticket[];
}
export interface LaterOrders {
  /** Customers can be offered later days, so staff have the switch for it. */
  offered: boolean;
  stopped: boolean;
  days: LaterKitchenDay[];
}

/** Everything booked for later days, and whether more can be. */
export async function laterOrders(ctx: Ctx, brandId: string, now = Date.now()): Promise<LaterOrders> {
  const [settings, on, tickets] = await Promise.all([getSettings(ctx, slotSettings), slotsOn(ctx), listLaterOrders(ctx, brandId, new Date(now))]);
  const groups = Map.groupBy(tickets, (t) => `${t.order.businessDate} ${t.order.locationId ?? ''}`);
  const names = groups.size ? await listLocations(ctx) : [];
  const days = await Promise.all(
    [...groups].map(async ([id, here]): Promise<LaterKitchenDay> => {
      const { businessDate, locationId } = here[0]!.order;
      const { openings, state } = await dayAt(ctx, settings, { brandId, locationId: locationId ?? '' }, businessDate!, now);
      const collects = here.map((t) => t.order.collectAt!.getTime());
      const starts = [...new Set([...state.starts, ...collects])].sort((a, b) => a - b);
      return {
        id,
        day: slotDay(collects[0]!),
        place: names.find((l) => l.id === locationId)?.name ?? '',
        times: starts.map((start) => ({ start, used: state.used.get(start) ?? 0, limit: state.limits?.get(start) ?? settings.limit, cooking: 0, spread: [], walkUps: 0 })),
        shut: collects.filter((t) => !openings.some((o) => o.opens <= t && t < o.closes)).length,
        orders: here,
      };
    }),
  );
  return { offered: !!on && on.daysAhead !== '0', stopped: settings.laterStopped, days };
}

/** Stop taking orders for later days, or take them again. It stays until switched back; orders already booked stay. */
export async function stopLater(ctx: Ctx, stopped: boolean): Promise<void> {
  const own = await getOverrides(ctx, slotSettings, 'account', ctx.tenantId);
  await saveOverrides(ctx, slotSettings, 'account', ctx.tenantId, { ...own, laterStopped: stopped });
  await notifyTruck(ctx.tenantId, { type: 'ordering.changed', brandId: (await currentBrand(ctx)).id });
}

async function bookedOrder(ctx: Ctx, orderId: string): Promise<Ticket> {
  const t = await getTicket(ctx, orderId);
  if (!t) throw notFound('Order');
  if (!t.order.collectAt || t.status?.closed || !PLACED_STATES.includes(t.order.paymentState)) throw new AppError('That order can’t be changed any more.', 'conflict');
  return t;
}

/** Its day hasn't come: it isn't one of today's orders yet. */
const forLaterDay = async (ctx: Ctx, order: Ticket['order'], now: number) => isUpcoming(order, now) && order.businessDate! > (await businessToday(ctx, new Date(now)));

/** Put an upcoming order in the queue now. */
export async function startEarly(ctx: Ctx, orderId: string, now = Date.now()): Promise<void> {
  const { order } = await bookedOrder(ctx, orderId);
  if (!isUpcoming(order, now)) return;
  if (await forLaterDay(ctx, order, now)) throw new AppError('That order is for another day.', 'conflict');
  await ctx.db.update(orders).set({ queueAt: new Date(now) }).where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId)));
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId });
}

/**
 * Give an order another time on its own day. A time without room answers `full` unless staff say to go over (`over`).
 * The customer's order page shows the new time by itself.
 */
export async function moveOrder(ctx: Ctx, orderId: string, start: number, over = false, now = Date.now()): Promise<{ full: boolean }> {
  const { order, lines, status } = await bookedOrder(ctx, orderId);
  const settings = await getSettings(ctx, slotSettings);
  const rules = rulesFrom(settings);
  const later = await forLaterDay(ctx, order, now);
  const there = { brandId: order.brandId, locationId: order.locationId ?? '' };
  const offer = later ? { place: there, state: (await dayAt(ctx, settings, there, order.businessDate!, now)).state } : await slotOffer(ctx, settings, order.brandId, (await orderingState(ctx, order.brandId)).session, 0, now);
  if (!offer.place || start <= now || !offer.state.starts.includes(start)) throw new AppError(later ? 'Choose one of that day’s times.' : 'Choose one of today’s times.');
  // Its own food makes room for itself.
  const mine = await ctx.db.select({ start: slotBookings.startsAt, portions: slotBookings.portions, locationId: slotBookings.locationId }).from(slotBookings).where(and(eq(slotBookings.tenantId, ctx.tenantId), eq(slotBookings.orderId, orderId)));
  const used = new Map(offer.state.used);
  for (const b of mine) if (b.locationId === offer.place.locationId && used.has(b.start)) used.set(b.start, used.get(b.start)! - b.portions);
  const portions = await portionsIn(ctx, lines);
  // Staff aren't held to the notice customers are.
  let parts = planOrder(rules, { ...offer.state, used, earliest: now }, start, portions);
  if (!parts && !over) return { full: true };
  parts ??= [{ start, portions: rules.fill === 'orders' ? 1 : portions }];
  // One the kitchen is already making stays in the queue; only its collection time changes.
  const waiting = !status || status.id === (await listStatuses(ctx))[0]?.id;
  const joins = waiting ? queueAt(rules, start, parts) : Math.min(order.queueAt?.getTime() ?? now, now);
  const rows = parts.filter((p) => p.portions > 0).map((p) => ({ tenantId: ctx.tenantId, ...offer.place!, orderId, startsAt: p.start, portions: p.portions }));
  await ctx.db.batch([
    ctx.db.delete(slotBookings).where(and(eq(slotBookings.tenantId, ctx.tenantId), eq(slotBookings.orderId, orderId))),
    ctx.db.update(orders).set({ collectAt: new Date(start), queueAt: new Date(joins), locationId: offer.place.locationId }).where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId))),
    ctx.db.insert(orderEvents).values(eventValues(ctx, orderId, 'moved', { from: order.collectAt!.getTime(), to: start })),
    ...(rows.length ? [ctx.db.insert(slotBookings).values(rows)] : []),
  ]);
  if (start !== order.collectAt!.getTime()) waitUntil(tellMoved(ctx, orderId));
  await notifyTruck(ctx.tenantId, { type: 'order.changed', brandId: order.brandId, orderId });
  return { full: false };
}

/** Close one of today's times to new orders, or open it again. Orders already in it stay. */
export async function closeTime(ctx: Ctx, start: number, closed: boolean, now = Date.now()): Promise<void> {
  const settings = await slotsOn(ctx);
  if (!settings) throw new AppError('Time slots are off.', 'conflict');
  const brand = await currentBrand(ctx);
  const { place, state } = await slotOffer(ctx, settings, brand.id, (await orderingState(ctx, brand.id)).session, 0, now);
  if (!place || start <= now || !state.starts.includes(start)) throw new AppError('Choose one of today’s times.');
  if (closed) {
    await ctx.db
      .insert(slotChanges)
      .values({ tenantId: ctx.tenantId, ...place, startsAt: start, slotLimit: 0 })
      .onConflictDoUpdate({ target: [slotChanges.tenantId, slotChanges.brandId, slotChanges.locationId, slotChanges.startsAt], set: { slotLimit: 0 } });
  } else {
    await ctx.db.delete(slotChanges).where(and(eq(slotChanges.tenantId, ctx.tenantId), eq(slotChanges.brandId, place.brandId), eq(slotChanges.locationId, place.locationId), eq(slotChanges.startsAt, start)));
  }
  await notifyTruck(ctx.tenantId, { type: 'ordering.changed', brandId: brand.id });
}

/** What the admin shows: the times and the orders still to start. */
export async function upcomingNow(ctx: Ctx, brandId: string, now = Date.now()) {
  const [state, tickets, later] = await Promise.all([orderingState(ctx, brandId), listKitchenOrders(ctx, brandId, 0), laterOrders(ctx, brandId, now)]);
  return { later, slots: await kitchenSlots(ctx, brandId, state, tickets, now), orders: tickets.filter((t) => isUpcoming(t.order, now)) };
}

/** Later days the truck is now closed on, with orders booked: someone has to tell those customers. */
export const laterWarnings = (later: LaterOrders): { id: string; title: string; text: string }[] =>
  later.days
    .filter((d) => d.shut)
    .map((d) => ({ id: `slots-shut-${d.id}-${d.shut}`, title: `${d.shut} booked order${d.shut === 1 ? '' : 's'} on ${d.day}, but you’re closed`, text: 'Move or cancel them, and let the customers know.' }));

/** What staff should know about booked orders, in words: the same on the kitchen display and Today. */
export function slotWarnings(slots: KitchenSlots | null, now = Date.now()): { id: string; now: boolean; title: string; text: string }[] {
  if (!slots) return [];
  const n = (count: number) => `${count} booked order${count === 1 ? '' : 's'}`;
  return [
    ...(slots.unopened && slots.unopened.startBy <= now ? [{ id: 'slots-unopened', now: true, title: 'Ordering isn’t open yet', text: `${n(slots.unopened.count)} today, and it’s time to start cooking.` }] : []),
    ...(slots.elsewhere ? [{ id: `slots-elsewhere-${slots.elsewhere.count}`, now: true, title: `${n(slots.elsewhere.count)} for ${slots.elsewhere.name}`, text: 'You’ve opened somewhere else. Move or cancel them, and let the customers know.' }] : []),
  ];
}

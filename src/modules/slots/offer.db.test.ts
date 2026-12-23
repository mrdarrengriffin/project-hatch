import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { businessDate, fromLondonInput } from '~/server/time';
import { businessFeatures, locationClosures, locationHours, locations, orderEvents, orderLines, orders, orderStatuses, slotBookings } from '~/db/schema';
import { cancelPhoneOrder } from '~/modules/orders/adjustments';
import { createOrder, expireStaleOpenOrders, placeOrder } from '~/modules/orders/service';
import { openSession } from '~/modules/sessions/service';
import { saveOverrides } from '~/modules/settings/service';
import { slotSettings } from '~/modules/settings/groups';
import { slotOffer, slotsOn, timesLeft } from './offer';
import { weekdayOf } from './openings';
import { bookSlots, slotUse } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let ctx: Ctx;
const today = businessDate(), at = (time: string) => fromLondonInput(`${today}T${time}`)!;
const place = { brandId: 'b_burgers', locationId: 'l_today' };
const basket = { lines: [], subtotalPence: 900, taxPence: 0, totalPence: 900, costPence: 0, stockUsed: [] } as never;

beforeAll(async () => {
  t = await startTestDb();
  await t.db.insert(businessFeatures).values({ tenantId: 't_demo', feature: 'slots' });
  ctx = await t.ctxFor('t_demo');
  await saveOverrides(ctx, slotSettings, 'account', 't_demo', { enabled: true });
  await t.db.delete(locationHours).where(eq(locationHours.tenantId, 't_demo'));
  await t.db.insert(locations).values({ id: place.locationId, tenantId: 't_demo', name: 'Today Street' });
  await t.db.insert(locationHours).values({ tenantId: 't_demo', locationId: place.locationId, weekday: weekdayOf(today), opens: '12:00', closes: '14:00' });
}, 30_000);
afterAll(() => t?.stop());

const book = async (over: { collectAt: number; queueAt: number }) => {
  const o = await createOrder(ctx, { brandId: place.brandId, session: null, locationId: place.locationId, collectAt: new Date(over.collectAt), queueAt: new Date(over.queueAt), channel: 'qr', customerName: 'Sam', basket });
  expect(await bookSlots(ctx, place, o.id, [{ start: over.collectAt, portions: 3 }], 8)).toBe(true);
  return o;
};
const used = async (start: number) => (await slotUse(ctx, place, [start])).used.get(start) ?? 0;
const read = async (id: string) => (await ctx.db.select().from(orders).where(eq(orders.id, id)))[0]!;

describe('today’s collection times, on a real local D1', () => {
  it('come from the opening hours before anyone has opened', async () => {
    const settings = (await slotsOn(ctx))!;
    const o = await slotOffer(ctx, settings, place.brandId, null, 0, at('11:00'));
    expect([o.place, o.locationName, o.opensAt]).toEqual([place, 'Today Street', at('12:00')]);
    expect(timesLeft(o)).toHaveLength(7);
    expect(timesLeft(o)[0]).toBe(at('12:15'));
    expect(timesLeft(await slotOffer(ctx, settings, place.brandId, null, 0, at('14:30')))).toEqual([]);
  });

  it('stop on a closed day', async () => {
    const settings = (await slotsOn(ctx))!;
    await t.db.insert(locationClosures).values({ tenantId: 't_demo', locationId: place.locationId, date: today });
    expect((await slotOffer(ctx, settings, place.brandId, null, 0, at('11:00'))).place).toBeNull();
    await t.db.delete(locationClosures).where(eq(locationClosures.locationId, place.locationId));
  });

  it('come back when the customer cancels in time, and the order joins nothing', async () => {
    const now = at('11:00'), o = await book({ collectAt: at('13:00'), queueAt: at('12:45') });
    await placeOrder(ctx, o.id, 'awaiting_payment', { print: false });
    expect(await used(at('13:00'))).toBe(3);
    await cancelPhoneOrder(ctx, o.id, now);
    expect(await used(at('13:00'))).toBe(0);
    expect((await read(o.id)).paymentState).toBe('voided');
    expect(await ctx.db.select().from(orderEvents).where(and(eq(orderEvents.orderId, o.id), eq(orderEvents.kind, 'voided')))).toHaveLength(1);
  });

  it('can’t be cancelled once it’s time to start, or once the kitchen has', async () => {
    const o = await book({ collectAt: at('13:15'), queueAt: at('13:00') });
    await placeOrder(ctx, o.id, 'awaiting_payment', { print: false });
    await expect(cancelPhoneOrder(ctx, o.id, at('13:00'))).rejects.toThrow('too late');
    const next = (await ctx.db.select().from(orderStatuses).where(eq(orderStatuses.tenantId, 't_demo')).orderBy(orderStatuses.sort))[1]!;
    await ctx.db.update(orders).set({ statusId: next.id }).where(eq(orders.id, o.id));
    await expect(cancelPhoneOrder(ctx, o.id, at('11:00'))).rejects.toThrow('too late');
    expect(await used(at('13:15'))).toBe(3);
  });

  it('are freed when a checkout never finished', async () => {
    const o = await book({ collectAt: at('13:30'), queueAt: at('13:15') });
    await expireStaleOpenOrders(ctx.db, Date.now() + 86_400_000);
    expect(await ctx.db.select().from(slotBookings).where(eq(slotBookings.orderId, o.id))).toEqual([]);
  });

  it('belong to the day’s session once staff open', async () => {
    const o = await book({ collectAt: at('12:30'), queueAt: at('12:15') });
    const placed = await placeOrder(ctx, o.id, 'awaiting_payment', { print: false });
    expect([placed.sessionId, placed.businessDate, typeof placed.number]).toEqual([null, today, 'number']);
    const session = await openSession(ctx, place.brandId, place.locationId);
    expect((await read(o.id)).sessionId).toBe(session.id);

    // Open with no hours set: a kiosk order still uses up the next slots, unless the owner doesn't count them.
    await t.db.delete(locationHours).where(eq(locationHours.locationId, place.locationId));
    const kiosk = async () => {
      const k = await createOrder(ctx, { brandId: place.brandId, session, channel: 'kiosk', customerName: '', basket });
      await ctx.db.insert(orderLines).values({ tenantId: 't_demo', orderId: k.id, itemId: 'i_classic', itemName: 'Classic Burger', variationId: 'v', variationName: '', quantity: 10, unitPence: 90, linePence: 900 } as never);
      await placeOrder(ctx, k.id, 'paid');
      return (await ctx.db.select().from(slotBookings).where(eq(slotBookings.orderId, k.id))).map((b) => b.portions);
    };
    expect(await kiosk()).toEqual([8, 2]);
    await saveOverrides(ctx, slotSettings, 'account', 't_demo', { enabled: true, countKiosk: false });
    expect(await kiosk()).toEqual([]);
  });
});

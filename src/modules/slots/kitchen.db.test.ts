import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { businessDate, fromLondonInput } from '~/server/time';
import { businessFeatures, locationHours, locations, orderEvents, orders, orderStatuses, slotBookings, tenants } from '~/db/schema';
import { phoneOrdering } from '~/modules/orders/phone';
import { createOrder, placeOrder, setStatus } from '~/modules/orders/service';
import { ordersWaiting } from '~/modules/orders/waiting';
import { openSession, pauseOrdering } from '~/modules/sessions/service';
import { saveOverrides } from '~/modules/settings/service';
import { phoneSettings, slotSettings } from '~/modules/settings/groups';
import { closeTime, moveOrder, slotWarnings, startEarly, upcomingNow } from './kitchen';
import { weekdayOf } from './openings';
import { isUpcoming } from './plan';
import { bookSlots, slotUse } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let ctx: Ctx;
const today = businessDate(), at = (time: string) => fromLondonInput(`${today}T${time}`)!;
const place = { brandId: 'b_burgers', locationId: 'l_today' };
const now = at('11:00');

beforeAll(async () => {
  t = await startTestDb();
  await t.db.insert(businessFeatures).values({ tenantId: 't_demo', feature: 'slots' });
  ctx = await t.ctxFor('t_demo');
  await saveOverrides(ctx, slotSettings, 'account', 't_demo', { enabled: true });
  await t.db.delete(locationHours).where(eq(locationHours.tenantId, 't_demo'));
  await t.db.insert(locations).values([{ id: place.locationId, tenantId: 't_demo', name: 'Today Street' }, { id: 'l_other', tenantId: 't_demo', name: 'Other Street' }]);
  await t.db.insert(locationHours).values(['l_today', 'l_other'].map((locationId) => ({ tenantId: 't_demo', locationId, weekday: weekdayOf(today), opens: locationId === 'l_today' ? '12:00' : '15:00', closes: locationId === 'l_today' ? '14:00' : '16:00' })));
}, 30_000);
afterAll(() => t?.stop());

const line = { itemId: 'i_classic', itemName: 'Classic Burger', variationId: 'v', variationName: '', categoryName: '', unitPence: 100, modifiersPence: 0, taxRateBp: 0, taxPence: 0, costPence: 0, allergens: [], modifiers: [] };
async function book(collect: string, portions: number) {
  const start = at(collect);
  const basket = { lines: [{ ...line, quantity: portions, linePence: 100 * portions }], subtotalPence: 100 * portions, taxPence: 0, totalPence: 100 * portions, costPence: 0, stockUsed: [] } as never;
  const o = await createOrder(ctx, { brandId: place.brandId, session: null, locationId: place.locationId, collectAt: new Date(start), queueAt: new Date(start - 15 * 60_000), channel: 'qr', customerName: 'Sam', basket });
  expect(await bookSlots(ctx, place, o.id, [{ start, portions }], 8)).toBe(true);
  await placeOrder(ctx, o.id, 'awaiting_payment', { print: false });
  return o.id;
}
const read = async (id: string) => (await t.db.select().from(orders).where(eq(orders.id, id)))[0]!;
const used = async (time: string) => (await slotUse(ctx, place, [at(time)])).used.get(at(time)) ?? 0;
const timeNow = async (time: string) => (await upcomingNow(ctx, place.brandId, now)).slots!.times.find((x) => x.start === at(time))!;

describe('the kitchen’s side of time slots, on a real local D1', () => {
  let big: string, small: string;

  it('lists today’s times with what’s booked, and warns once it’s time to start and nobody has opened', async () => {
    big = await book('13:00', 6);
    small = await book('13:15', 3);
    const { slots, orders: list } = await upcomingNow(ctx, place.brandId, now);
    expect(slots!.times).toHaveLength(7);
    expect(await timeNow('13:00')).toMatchObject({ used: 6, limit: 8, cooking: 0 });
    expect(list.map((o) => o.order.id).sort()).toEqual([big, small].sort());
    expect(slotWarnings(slots, now)).toEqual([]);
    expect(slotWarnings(slots, at('12:45'))[0]!.text).toContain('2 booked orders today');
  });

  it('moves an order: refused when full unless staff insist, and its own food makes room for itself', async () => {
    expect(await moveOrder(ctx, small, at('13:00'), false, now)).toEqual({ full: false }); // 2 fit there, 1 in the slot before
    expect([await used('13:00'), await used('12:45'), await used('13:15')]).toEqual([8, 1, 0]);
    expect((await read(small)).queueAt?.getTime()).toBe(at('12:30'));
    expect((await timeNow('12:45')).spread).toMatchObject([{ name: 'Sam', portions: 1, at: at('13:00') }]);
    // It can go back to a time only it was using.
    expect(await moveOrder(ctx, small, at('12:45'), false, now)).toEqual({ full: false });
    // 12:30 and the slot before it are both taken.
    await book('12:30', 8);
    await book('12:15', 8);
    expect(await moveOrder(ctx, small, at('12:30'), false, now)).toEqual({ full: true });
    expect((await read(small)).collectAt?.getTime()).toBe(at('12:45'));
    expect(await moveOrder(ctx, small, at('12:30'), true, now)).toEqual({ full: false });
    expect(await used('12:30')).toBe(11);
    await expect(moveOrder(ctx, small, at('10:45'), true, now)).rejects.toThrow('today’s times');
    const events = await t.db.select().from(orderEvents).where(eq(orderEvents.orderId, small));
    expect(events.filter((e) => e.kind === 'moved')).toHaveLength(3);
  });

  it('closes a time to new orders and opens it again', async () => {
    await closeTime(ctx, at('13:45'), true, now);
    await closeTime(ctx, at('13:45'), true, now);
    expect((await timeNow('13:45')).limit).toBe(0);
    expect(await bookSlots(ctx, place, big, [{ start: at('13:45'), portions: 1 }], 8)).toBe(false);
    await closeTime(ctx, at('13:45'), false, now);
    expect((await timeNow('13:45')).limit).toBe(8);
  });

  it('starts one early, by hand or by working on it', async () => {
    // Real clock from here: put both in the future.
    const later = new Date(Date.now() + 3_600_000);
    await t.db.update(orders).set({ queueAt: later }).where(eq(orders.tenantId, 't_demo'));
    await startEarly(ctx, big);
    expect(isUpcoming(await read(big))).toBe(false);
    const second = (await t.db.select().from(orderStatuses).where(eq(orderStatuses.tenantId, 't_demo')).orderBy(orderStatuses.sort))[1]!;
    await setStatus(ctx, small, second.id);
    expect(isUpcoming(await read(small))).toBe(false);
  });

  it('doesn’t count upcoming orders as waiting, warns when opened elsewhere, and keeps later times in a pause', async () => {
    const id = await book('13:30', 1);
    await openSession(ctx, place.brandId, 'l_other');
    await t.db.update(orders).set({ queueAt: new Date(Date.now() + 3_600_000) }).where(eq(orders.id, id));
    const waiting = await ordersWaiting(ctx, place.brandId);
    await startEarly(ctx, id);
    expect(await ordersWaiting(ctx, place.brandId)).toBe(waiting + 1);
    await t.db.update(orders).set({ queueAt: new Date(Date.now() + 3_600_000) }).where(eq(orders.id, id));
    const { slots } = await upcomingNow(ctx, place.brandId);
    expect(slots!.elsewhere).toEqual({ count: 3, name: 'Today Street' });

    // Opened with no hours there today: times for the next three hours. A 60 minute pause takes the first hour's.
    await t.db.delete(locationHours).where(eq(locationHours.locationId, 'l_other'));
    await saveOverrides(ctx, phoneSettings, 'account', 't_demo', { enabled: true });
    await pauseOrdering(ctx, place.brandId, 60);
    const paused = await phoneOrdering(ctx);
    expect(paused.closed).toBeNull();
    expect(paused.slots!.state.earliest).toBeGreaterThan(Date.now() + 59 * 60_000);
    await pauseOrdering(ctx, place.brandId, null);
    expect((await phoneOrdering(ctx)).closed).toBe('paused');
  });

  it('never touches another business’s orders', async () => {
    await t.db.insert(tenants).values({ id: 't_k', slug: 'kk', name: 'Other Truck' });
    const other = await t.ctxFor('t_k');
    await expect(startEarly(other, big)).rejects.toThrow();
    await expect(moveOrder(other, big, at('13:30'), true, now)).rejects.toThrow();
    expect((await t.db.select().from(slotBookings).where(eq(slotBookings.orderId, big))).length).toBeGreaterThan(0);
  });
});

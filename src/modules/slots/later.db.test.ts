import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { businessDate, fromLondonInput } from '~/server/time';
import { businessFeatures, locationClosures, locationHours, locations, orders, stockMovements } from '~/db/schema';
import { createOrder, listKitchenOrders, listLaterOrders, placeOrder } from '~/modules/orders/service';
import { openSession } from '~/modules/sessions/service';
import { slotSettings } from '~/modules/settings/groups';
import { businessToday, saveOverrides } from '~/modules/settings/service';
import { kitchenSlots, laterOrders, laterWarnings, moveOrder, startEarly, stopLater } from './kitchen';
import { hoursClash, laterDays, slotsOn } from './offer';
import { bookSlots } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let ctx: Ctx;
const day = (n: number) => businessDate(new Date(Date.parse(`${businessDate()}T12:00:00Z`) + n * 86_400_000));
const at = (n: number, time: string) => fromLondonInput(`${day(n)}T${time}`)!;
const market = { brandId: 'b_burgers', locationId: 'l_a' };
const settings = async () => (await slotsOn(ctx))!;
const open = (locationId: string, opens: string, closes: string) => Array.from({ length: 7 }, (_, i) => ({ tenantId: 't_demo', locationId, weekday: i + 1, opens, closes }));

beforeAll(async () => {
  t = await startTestDb();
  await t.db.insert(businessFeatures).values({ tenantId: 't_demo', feature: 'slots' });
  ctx = await t.ctxFor('t_demo');
  await saveOverrides(ctx, slotSettings, 'account', 't_demo', { enabled: true, daysAhead: '7' });
  await t.db.delete(locationHours).where(eq(locationHours.tenantId, 't_demo'));
  await t.db.insert(locations).values([{ id: 'l_a', tenantId: 't_demo', name: 'Market' }, { id: 'l_b', tenantId: 't_demo', name: 'Harbour' }]);
  await t.db.insert(locationHours).values([...open('l_a', '12:00', '14:00'), ...open('l_b', '17:00', '19:00')]);
}, 30_000);
afterAll(() => t?.stop());

const basket = { lines: [], subtotalPence: 900, taxPence: 0, totalPence: 900, costPence: 0, stockUsed: [{ ingredientId: 'g_test', name: 'Test', unit: 'each', qty: 1 }] } as never;
async function book(n: number, time: string) {
  const collect = at(n, time);
  const o = await createOrder(ctx, { ...market, session: null, collectAt: new Date(collect), queueAt: new Date(collect - 900_000), channel: 'qr', customerName: 'Sam', customerPhone: '07700900123', basket });
  expect(await bookSlots(ctx, market, o.id, [{ start: collect, portions: 3 }], 8)).toBe(true);
  return placeOrder(ctx, o.id, 'awaiting_payment', { print: false });
}

describe('later days, on a real local D1', () => {
  it('are each day at each place, up to the number the owner chose', async () => {
    const days = await laterDays(ctx, await settings(), 'b_burgers');
    expect(days).toHaveLength(14);
    expect(days.slice(0, 2).map((d) => [d.date, d.locationName, d.state.starts[0]])).toEqual([[day(1), 'Market', at(1, '12:15')], [day(1), 'Harbour', at(1, '17:15')]]);
    expect(await laterDays(ctx, { ...(await settings()), daysAhead: '0' }, 'b_burgers')).toEqual([]);
  });

  it('leave out closed days, places not taking them, and hours that overlap', async () => {
    const names = async () => (await laterDays(ctx, await settings(), 'b_burgers')).filter((d) => d.date === day(2)).map((d) => d.locationName);
    await t.db.insert(locationClosures).values({ tenantId: 't_demo', locationId: 'l_a', date: day(2) });
    expect(await names()).toEqual(['Harbour']);
    await t.db.delete(locationClosures).where(eq(locationClosures.locationId, 'l_a'));
    expect(await hoursClash(ctx)).toBeNull();
    await t.db.update(locationHours).set({ opens: '13:00' }).where(eq(locationHours.locationId, 'l_b'));
    expect(await names()).toEqual([]);
    expect((await hoursClash(ctx))?.places.sort()).toEqual(['Harbour', 'Market']);
    await t.db.update(locations).set({ bookAhead: false }).where(eq(locations.id, 'l_b'));
    expect([await names(), await hoursClash(ctx)]).toEqual([['Market'], null]);
  });

  it('stop with staff’s switch, keeping the owner’s settings and what’s booked', async () => {
    await stopLater(ctx, true);
    expect(await laterDays(ctx, await settings(), 'b_burgers')).toEqual([]);
    expect(await laterOrders(ctx, 'b_burgers')).toMatchObject({ offered: true, stopped: true });
    await stopLater(ctx, false);
    expect((await laterDays(ctx, await settings(), 'b_burgers')).length).toBe(7);
  });

  it('keep their orders out of today’s kitchen, moved only within their day', async () => {
    const o = await book(2, '12:30');
    expect([o.businessDate, o.sessionId]).toEqual([day(2), null]);
    const today = await listKitchenOrders(ctx, 'b_burgers', 0);
    expect(today.some((x) => x.order.id === o.id)).toBe(false);
    expect((await kitchenSlots(ctx, 'b_burgers', { state: 'open', session: null } as never, today))?.unopened).toBeNull();
    const [d] = (await laterOrders(ctx, 'b_burgers')).days;
    expect([d!.place, d!.orders.length, d!.shut, d!.times.find((x) => x.start === at(2, '12:30'))?.used]).toEqual(['Market', 1, 0, 3]);
    await expect(startEarly(ctx, o.id)).rejects.toThrow('another day');
    await expect(moveOrder(ctx, o.id, at(3, '12:30'))).rejects.toThrow('that day’s times');
    // Staff can still move one after customers can't order for that day any more.
    await stopLater(ctx, true);
    expect(await moveOrder(ctx, o.id, at(2, '13:00'))).toEqual({ full: false });
    await stopLater(ctx, false);
    await t.db.insert(locationClosures).values({ tenantId: 't_demo', locationId: 'l_a', date: day(2) });
    expect(laterWarnings(await laterOrders(ctx, 'b_burgers'))[0]?.title).toMatch(/^1 booked order on .*, but you’re closed$/);
    await t.db.delete(locationClosures).where(eq(locationClosures.locationId, 'l_a'));
  });

  it('are in the kitchen on the day, however long ago they were placed, and take their stock once when it opens', async () => {
    const o = await book(3, '12:30');
    const moves = () => ctx.db.$count(stockMovements, and(eq(stockMovements.tenantId, 't_demo'), eq(stockMovements.orderId, o.id)));
    expect(await moves()).toBe(0);
    // Its day comes: the same order, ordered days ago for today.
    const soon = new Date(Date.now() + 3_600_000);
    await t.db.update(orders).set({ stockUsed: [{ ingredientId: (await t.db.query.ingredients.findFirst())!.id, name: 'Test', unit: 'each', qty: 1 }] as never, businessDate: await businessToday(ctx), placedAt: new Date(Date.now() - 3 * 86_400_000), collectAt: soon, queueAt: soon }).where(eq(orders.id, o.id));
    expect((await listKitchenOrders(ctx, 'b_burgers', 0)).some((x) => x.order.id === o.id)).toBe(true);
    expect((await listLaterOrders(ctx, 'b_burgers')).some((x) => x.order.id === o.id)).toBe(false);
    await openSession(ctx, 'b_burgers', 'l_a');
    expect(await moves()).toBe(1);
  });
});

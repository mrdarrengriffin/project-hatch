import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { orders, tenants, tradingSessions } from '~/db/schema';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { todayGlance } from '~/modules/reports/service';
import { openSession } from '~/modules/sessions/service';
import { businessToday } from '~/modules/settings/service';
import type { Ctx } from '~/server/context';
import { startTestDb } from '~/test/d1';
import { bookedForCustomer, createOrder, listOrders, phonesOwnOrders, placeOrder } from './service';

/** Booked orders (#58) in the order list, Today's figures and the cash-up. */
let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
let date: string;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
  date = await businessToday(demo);
}, 30_000);
afterAll(() => t?.stop());

const mins = (n: number) => new Date(Date.now() + n * 60_000);
async function order(collectIn: number | null, sessionId?: string) {
  const menu = await loadBrandMenu(demo, 'b_burgers');
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  const o = await createOrder(demo, { brandId: 'b_burgers', session: null, channel: collectIn === null ? 'kiosk' : 'qr', collectAt: collectIn === null ? null : mins(collectIn), queueAt: collectIn === null ? null : mins(collectIn - 15), basket });
  await placeOrder(demo, o.id, collectIn === null ? 'paid' : 'awaiting_payment');
  // Whatever the time of day the tests run, all of them belong to today.
  await t.db.update(orders).set({ businessDate: date, ...(sessionId && { sessionId }) }).where(eq(orders.id, o.id));
  return o.id;
}
const ids = async (f: Parameters<typeof listOrders>[1]) => (await listOrders(demo, { brandId: 'b_burgers', date, ...f })).map((r) => r.order.id);

describe('booked orders, on a real local D1', () => {
  it('lists the soonest collection first, only the upcoming ones when asked, and counts them once the kitchen has them', async () => {
    const before = await todayGlance(demo, 'b_burgers', date);
    const [late, now, soon, joined] = [await order(120), await order(null), await order(60), await order(5)];
    expect((await ids({ byCollection: true })).slice(0, 3)).toEqual([joined, soon, late]);
    expect((await ids({ byCollection: true })).indexOf(now)).toBeGreaterThan(2);
    expect((await ids({})).slice(0, 4).sort()).toEqual([late, now, soon, joined].sort());
    expect(await ids({ upcoming: true, byCollection: true })).toEqual([soon, late]);
    const after = await todayGlance(demo, 'b_burgers', date);
    expect(after.today.count - before.today.count).toBe(2);
    expect(after.upcoming - before.upcoming).toBe(2);
  });

  it('puts one booked in an earlier shift and not yet paid into the shift that takes the money', async () => {
    const [lunch] = await t.db
      .insert(tradingSessions)
      .values({ tenantId: 't_demo', brandId: 'b_burgers', locationId: 'l_market', businessDate: date, state: 'closed', openedAt: mins(-300), closedAt: mins(-60) })
      .returning();
    const [unpaid, paid, missed] = [await order(90, lunch!.id), await order(90, lunch!.id), await order(-120, lunch!.id)];
    await t.db.update(orders).set({ paymentState: 'paid' }).where(eq(orders.id, paid));
    const evening = await openSession(demo, 'b_burgers', 'l_market');
    const session = async (id: string) => (await t.db.query.orders.findFirst({ where: eq(orders.id, id) }))!.sessionId;
    expect(await session(unpaid)).toBe(evening.id);
    expect(await session(paid)).toBe(lunch!.id);
    expect(await session(missed)).toBe(lunch!.id);
  });

  it('gives a customer their reminder and the way back to their order, only while it’s to come and only from its own business (#59)', async () => {
    const [soon, walkUp, gone] = [await order(60), await order(null), await order(60)];
    await t.db.update(orders).set({ paymentState: 'voided' }).where(eq(orders.id, gone));
    expect(await bookedForCustomer(demo, soon)).toMatchObject({ order: { id: soon }, moves: 0 });
    for (const id of [walkUp, gone]) expect(await bookedForCustomer(demo, id)).toBeNull();
    expect(await bookedForCustomer(demo, soon, Date.now() + 2 * 3_600_000)).toBeNull();
    expect((await phonesOwnOrders(demo, [gone, soon, walkUp])).map((o) => o.order.id)).toEqual([soon]);
    await t.db.insert(tenants).values({ id: 't_booked', slug: 'booked-other', name: 'Other' });
    const other = { ...demo, tenantId: 't_booked' };
    expect(await bookedForCustomer(other, soon)).toBeNull();
    expect(await phonesOwnOrders(other, [soon])).toEqual([]);
  });
});

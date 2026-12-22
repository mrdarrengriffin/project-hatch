import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { tradingSessions } from '~/db/schema';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { createOrder, placeOrder } from '~/modules/orders/service';
import { closeStaleSessions, getSession, sessionForOrder } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

async function placed() {
  const session = await sessionForOrder(demo, 'b_burgers');
  const menu = await loadBrandMenu(demo, 'b_burgers');
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  return placeOrder(demo, (await createOrder(demo, { brandId: 'b_burgers', session, channel: 'kiosk', basket })).id, 'paid');
}

describe('the business day (#50, A4), on a real local D1', () => {
  it('a shift past midnight is one day: its orders keep its date and one run of numbers, and the night close waits for the day to turn', async () => {
    const first = await placed();
    const session = (await getSession(demo, first.sessionId!))!;
    // As if the shift opened yesterday evening and it's now past midnight.
    await t.db.update(tradingSessions).set({ businessDate: '2026-12-21' }).where(eq(tradingSessions.id, session.id));
    const a = await placed();
    const b = await placed();
    expect([a.businessDate, b.businessDate]).toEqual(['2026-12-21', '2026-12-21']);
    expect(b.number).toBe(a.number! + 1);

    // 01:00 London on the 22nd: still the 21st (the day starts at 04:00 by default), so the shift stays open.
    expect(await closeStaleSessions(t.db, new Date(Date.UTC(2026, 11, 22, 1, 0)))).toBe(0);
    expect((await getSession(demo, session.id))?.state).not.toBe('closed');
    // 04:30: the 22nd has begun, so it's closed.
    expect(await closeStaleSessions(t.db, new Date(Date.UTC(2026, 11, 22, 4, 30)))).toBe(1);
    expect((await getSession(demo, session.id))?.state).toBe('closed');
  });
});

describe('the waiting time (#50, B4)', () => {
  it('counts orders in the open shift until they reach a closed status', async () => {
    const { ordersWaiting } = await import('~/modules/orders/waiting');
    const { orders } = await import('~/db/schema');
    const a = await placed();
    const b = await placed();
    const c = await placed();
    // The first test's shift was closed, so its orders (still New) don't count.
    expect(await ordersWaiting(demo, 'b_burgers')).toBe(3);
    // The demo's statuses are New, Preparing, Collected: orders on the grill are still waiting.
    await t.db.update(orders).set({ statusId: 's_preparing' }).where(eq(orders.id, a.id));
    await t.db.update(orders).set({ statusId: 's_preparing' }).where(eq(orders.id, b.id));
    expect(await ordersWaiting(demo, 'b_burgers')).toBe(3);
    await t.db.update(orders).set({ statusId: 's_collected' }).where(eq(orders.id, c.id));
    expect(await ordersWaiting(demo, 'b_burgers')).toBe(2);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { locationHours, orders } from '~/db/schema';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { createOrder, placeOrder } from '~/modules/orders/service';
import { placesIn } from '~/modules/reports/service';
import { businessToday } from '~/modules/settings/service';
import { addClosure, listClosures, listHours, removeClosure, saveWeek, setLocationActive } from '~/modules/tenancy/locations';
import { currentSession, moveSession, openSession, pauseOrdering } from './service';
import { todayBar } from './today';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

const B = 'b_burgers';
async function sell() {
  const session = (await currentSession(demo, B))!;
  const menu = await loadBrandMenu(demo, B);
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  return placeOrder(demo, (await createOrder(demo, { brandId: B, session, channel: 'kiosk', basket })).id, 'paid');
}

describe('the week and closed days (#70), on a real local D1', () => {
  it('saves the whole week at once, leaving an archived place’s hours alone', async () => {
    const week = Array.from({ length: 7 }, (_, i) => ['l_market', 'l_park'].map((locationId, n) => ({ weekday: i + 1, locationId, opens: n ? '17:00' : '11:00', closes: n ? '21:00' : '14:00' }))).flat();
    await saveWeek(demo, week);
    const hours = await listHours(demo);
    expect(hours.get('l_market')?.get(7)).toEqual([{ opens: '11:00', closes: '14:00' }]);
    expect(await t.db.$count(locationHours, eq(locationHours.tenantId, 't_demo'))).toBe(14);

    await setLocationActive(demo, 'l_park', false);
    await expect(saveWeek(demo, week)).rejects.toThrow();
    await saveWeek(demo, []);
    expect([...(await listHours(demo)).keys()]).toEqual(['l_park']);
    await setLocationActive(demo, 'l_park', true);
    await saveWeek(demo, week);
  });

  it('closes everywhere or one place, once each however often it’s added', async () => {
    await addClosure(demo, null, '2099-12-25', 'Christmas');
    await addClosure(demo, 'l_park', '2099-12-25', 'Party');
    const on = async () => (await listClosures(demo, '2099-12-01')).map((c) => `${c.locationId} ${c.reason}`).sort();
    expect(await on()).toEqual(['l_market Christmas', 'l_park Party']);
    await removeClosure(demo, 'l_park', '2099-12-25');
    expect(await on()).toEqual(['l_market Christmas']);
    await removeClosure(demo, null, '2099-12-25');
    expect(await on()).toEqual([]);
  });
});

describe('moving while open (#70, #71)', () => {
  it('counts new orders at the new place, keeps earlier ones, and stays one shift', async () => {
    await expect(moveSession(demo, B, 'l_park')).rejects.toThrow('Open ordering first');
    const session = await openSession(demo, B, 'l_market', false, 5000);
    const first = await sell();
    await moveSession(demo, B, 'l_park');
    const second = await sell();
    const place = async (id: string) => (await t.db.query.orders.findFirst({ where: eq(orders.id, id) }))!.locationId;
    expect([await place(first.id), await place(second.id)]).toEqual(['l_market', 'l_park']);
    const now = (await currentSession(demo, B))!;
    expect([now.id, now.locationId, now.openingFloatPence]).toEqual([session.id, 'l_park', 5000]);
    expect((await placesIn(demo, [session.id])).get(session.id)).toEqual([
      { locationId: 'l_market', orders: 1, takingsPence: first.totalPence },
      { locationId: 'l_park', orders: 1, takingsPence: second.totalPence },
    ]);
    await expect(moveSession(demo, B, 'l_nope')).rejects.toThrow();
  });

  it('draws the day: both places’ hours, the shift and a pause', async () => {
    await pauseOrdering(demo, B, 10);
    const today = await businessToday(demo);
    const { planned, bar } = await todayBar(demo, B, today);
    expect(planned.map((o) => o.place)).toEqual(['Market Square', 'Business Park']);
    expect([bar!.hours.length, bar!.open.length, bar!.paused.length]).toEqual([2, 1, 1]);
    expect(bar!.paused[0]!.to).toBeGreaterThan(Date.now() + 8 * 60_000);
    // Closed there today: its hours aren't drawn.
    await addClosure(demo, 'l_park', today, '');
    expect((await todayBar(demo, B, today)).planned.map((o) => o.place)).toEqual(['Market Square']);
  });
});

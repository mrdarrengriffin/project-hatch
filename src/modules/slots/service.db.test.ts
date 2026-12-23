import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { brands, locations, orders, slotChanges, tenants } from '~/db/schema';
import { bookSlots, bookWalkUp, releaseSlots, slotUse } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx, other: Ctx;
const START = Date.UTC(2027, 0, 5, 18), NEXT = START + 900_000;
const place = { brandId: 'b_burgers', locationId: 'l_slots' }, elsewhere = { brandId: 'b_slots_other', locationId: 'l_slots_other' };

beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
  await t.db.insert(tenants).values({ id: 't_slots', slug: 'slots', name: 'Other Truck' });
  other = await t.ctxFor('t_slots');
  await t.db.insert(brands).values({ id: elsewhere.brandId, tenantId: 't_slots', slug: 'other', name: 'Other Truck' });
  await t.db.insert(locations).values([{ id: place.locationId, tenantId: 't_demo', name: 'Slot test' }, { id: elsewhere.locationId, tenantId: 't_slots', name: 'Elsewhere' }]);
}, 30_000);
afterAll(() => t?.stop());

async function order(ctx: Ctx, brandId = place.brandId) {
  const [row] = await ctx.db.insert(orders).values({ tenantId: ctx.tenantId, brandId, channel: 'kiosk', subtotalPence: 100, totalPence: 100 }).returning({ id: orders.id });
  return row!.id;
}
const used = async (ctx: Ctx, where: typeof place, start: number) => (await slotUse(ctx, where, [start])).used.get(start) ?? 0;

describe('booking slots, on a real local D1', () => {
  it('gives the last space to only one of many customers at the same moment', async () => {
    const ids = await Promise.all(Array.from({ length: 6 }, () => order(demo)));
    const got = await Promise.all(ids.map((id) => bookSlots(demo, place, id, [{ start: START, portions: 3 }], 8)));
    expect(got.filter(Boolean)).toHaveLength(2);
    expect(await used(demo, place, START)).toBe(6);
  });

  it('books all of a big order or none of it', async () => {
    const id = await order(demo);
    expect(await bookSlots(demo, place, id, [{ start: NEXT, portions: 8 }, { start: START, portions: 3 }], 8)).toBe(false);
    expect(await used(demo, place, NEXT)).toBe(0);
    expect(await bookSlots(demo, place, id, [{ start: NEXT, portions: 8 }, { start: START, portions: 2 }], 8)).toBe(true);
    await releaseSlots(demo, id);
    expect([await used(demo, place, START), await used(demo, place, NEXT)]).toEqual([6, 0]);
  });

  it('refuses a slot staff have closed since', async () => {
    const start = NEXT + 900_000;
    await demo.db.insert(slotChanges).values({ tenantId: 't_demo', ...place, startsAt: start, slotLimit: 0 });
    expect((await slotUse(demo, place, [start])).limits!.get(start)).toBe(0);
    expect(await bookSlots(demo, place, await order(demo), [{ start, portions: 1 }], 8)).toBe(false);
  });

  it('lets a kiosk order go over the limit, and then phone orders wait', async () => {
    await bookWalkUp(demo, place, await order(demo), [{ start: START, portions: 4 }]);
    expect(await used(demo, place, START)).toBe(10);
    expect(await bookSlots(demo, place, await order(demo), [{ start: START, portions: 1 }], 8)).toBe(false);
  });

  it("keeps businesses apart: one's bookings never fill or free another's", async () => {
    const id = await order(other, elsewhere.brandId);
    expect(await bookSlots(other, elsewhere, id, [{ start: START, portions: 8 }], 8)).toBe(true);
    expect(await used(demo, elsewhere, START)).toBe(0);
    await releaseSlots(demo, id);
    expect(await used(other, elsewhere, START)).toBe(8);
  });
});

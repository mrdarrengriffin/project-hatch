import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { issues, orders } from '~/db/schema';
import { startTestDb } from '~/test/d1';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { sessionForOrder } from '~/modules/sessions/service';
import { KEEP_NAMES_DAYS, removeOldNames } from './names';
import { createOrder } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
}, 30_000);
afterAll(() => t?.stop());

describe('customers’ names (D76), on a real local D1', () => {
  it('come off old orders and reports, and stay on recent ones', async () => {
    const ctx = await t.ctxFor('t_demo');
    const session = await sessionForOrder(ctx, 'b_burgers');
    const menu = await loadBrandMenu(ctx, 'b_burgers');
    const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
    const make = (customerName: string) => createOrder(ctx, { brandId: 'b_burgers', session, channel: 'kiosk', customerName, basket });
    const [old, recent] = [await make('Sam'), await make('Ana Maria')];
    const long = new Date(Date.now() - (KEEP_NAMES_DAYS + 1) * 86_400_000);
    await t.db.update(orders).set({ createdAt: long }).where(eq(orders.id, old.id));
    const report = (number: number, orderLabel: string, createdAt: Date) => t.db.insert(issues).values({ tenantId: 't_demo', number, area: 'other', severity: 'fyi', message: 'Test', source: 'admin', reporter: 'Test', orderLabel, createdAt });
    await report(901, '#12 Ana Maria', long);
    await report(902, '#13', long);
    await report(903, '#14 Sam', new Date());

    expect(await removeOldNames(t.db, true)).toBe(1);
    const after = await t.db.select({ id: orders.id, name: orders.customerName, total: orders.totalPence }).from(orders);
    expect(after.find((o) => o.id === old.id)).toEqual({ id: old.id, name: '', total: old.totalPence });
    expect(after.find((o) => o.id === recent.id)?.name).toBe('Ana Maria');
    expect((await t.db.select({ l: issues.orderLabel }).from(issues).where(sql`${issues.number} > 900`)).map((r) => r.l)).toEqual(['#12', '#13', '#14 Sam']);
  });

  it('runs by itself only in the small hours', async () => {
    expect(await removeOldNames(t.db, false, Date.UTC(2027, 0, 5, 12))).toBeUndefined();
    expect(await removeOldNames(t.db, false, Date.UTC(2027, 0, 5, 3))).toBeTypeOf('number');
  });
});

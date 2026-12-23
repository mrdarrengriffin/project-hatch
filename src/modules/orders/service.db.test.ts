import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { tenants } from '~/db/schema';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { openSession, sessionForOrder } from '~/modules/sessions/service';
import { getBrand } from '~/modules/tenancy/service';
import { payAtWindow } from '~/modules/payments/service';
import { createOrder, getOrder, isRepeatCheckout, listKitchenOrders, overPhoneLimit, type NewOrder } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

/** A new, priced order for the demo's burger brand (open: not yet paid or placed). */
async function newOrder(ctx: Ctx, extra: Partial<NewOrder> = {}) {
  const brand = await getBrand(ctx, 'b_burgers');
  const session = await sessionForOrder(ctx, brand.id);
  const menu = await loadBrandMenu(ctx, brand.id);
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  return createOrder(ctx, { brandId: brand.id, session, channel: 'kiosk', basket, ...extra });
}

describe('orders, on a real local D1', () => {
  it('saves a priced order, and placing it puts it on the kitchen display with a number', async () => {
    const order = await newOrder(demo);
    expect(order.paymentState).toBe('open');
    expect(order.totalPence).toBe(850);
    const placed = await payAtWindow(demo, order);
    expect(placed.number).toBeGreaterThan(0);
    const board = await listKitchenOrders(demo, 'b_burgers', 60);
    expect(board.find((x) => x.order.id === order.id)?.lines).toHaveLength(1);
  });

  it("keeps businesses apart: another business can't read the order", async () => {
    const order = await newOrder(demo);
    await t.db.insert(tenants).values({ id: 't_other', slug: 'other', name: 'Other Truck' }).onConflictDoNothing();
    const other = await t.ctxFor('t_other');
    expect(await getOrder(other, order.id)).toBeNull();
    expect(await getOrder(demo, order.id)).not.toBeNull();
  });

  it('refuses a second order with the same checkout key, and says why (#47)', async () => {
    const key = crypto.randomUUID();
    await newOrder(demo, { checkoutKey: key });
    const again = await newOrder(demo, { checkoutKey: key }).catch((e: unknown) => e);
    expect(isRepeatCheckout(again)).toBe(true);
  });

  it('counts phone orders in the order they arrived, expiring the one past the limit (#47)', async () => {
    const brand = await getBrand(demo, 'b_burgers');
    const session = await sessionForOrder(demo, brand.id);
    const menu = await loadBrandMenu(demo, brand.id);
    const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
    const first = await createOrder(demo, { brandId: brand.id, session, channel: 'qr', basket });
    const second = await createOrder(demo, { brandId: brand.id, session, channel: 'qr', basket });
    // Both arrived before either was checked: the first is within a limit of 1, the second is past it.
    expect(await overPhoneLimit(demo, first, 1)).toBe(false);
    expect(await overPhoneLimit(demo, second, 1)).toBe(true);
    expect((await getOrder(demo, second.id))?.paymentState).toBe('expired');
  });
});

describe('phone ordering before anyone has opened', () => {
  it('waits, and says so, until someone opens', async () => {
    const { phoneOrdering, phonesWaiting } = await import('./phone');
    const { orderingState } = await import('~/modules/sessions/service');
    const { brands, businessFeatures, settings } = await import('~/db/schema');
    await t.db.insert(tenants).values({ id: 't_early', slug: 'early', name: 'Early Truck' });
    await t.db.insert(brands).values({ id: 'b_early', tenantId: 't_early', slug: 'early', name: 'Early Truck' });
    let early = await t.ctxFor('t_early');
    const waiting = async () => phonesWaiting(early, await orderingState(early, 'b_early'));
    expect(await waiting()).toBe(false); // no phone ordering, so nothing to wait for
    await t.db.insert(businessFeatures).values({ tenantId: 't_early', feature: 'phone' });
    await t.db.insert(settings).values({ tenantId: 't_early', scope: 'account', scopeId: 't_early', group: 'phone', values: { enabled: true }, updatedAt: new Date() });
    early = await t.ctxFor('t_early'); // a new request: features are read once in each
    expect([await waiting(), (await phoneOrdering(early)).closed]).toEqual([true, 'notTrading']);
    await openSession(early, 'b_early', null);
    expect([await waiting(), (await phoneOrdering(early)).closed]).toEqual([false, null]);
  });
});

describe('phone ordering stops when the kitchen goes quiet (#47)', () => {
  it('closes phone ordering once the brand has kitchen displays and none has been seen for 10 minutes', async () => {
    const { phoneOrdering } = await import('./phone');
    const { businessFeatures, devices, settings } = await import('~/db/schema');
    await t.db.insert(businessFeatures).values({ tenantId: 't_demo', feature: 'phone' }).onConflictDoNothing();
    await t.db.delete(settings).where(and(eq(settings.tenantId, 't_demo'), eq(settings.group, 'phone')));
    await t.db.insert(settings).values({ tenantId: 't_demo', scope: 'account', scopeId: 't_demo', group: 'phone', values: { enabled: true }, updatedAt: new Date() });
    await sessionForOrder(demo, 'b_burgers');
    const [kds] = await t.db.insert(devices).values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'kds', name: 'Test KDS', status: 'active', lastSeenAt: new Date() }).returning();
    expect((await phoneOrdering(demo)).closed).toBeNull();
    await t.db.update(devices).set({ lastSeenAt: new Date(Date.now() - 11 * 60_000) }).where(eq(devices.id, kds!.id));
    expect((await phoneOrdering(demo)).closed).toBe('kitchenQuiet');
  });
});

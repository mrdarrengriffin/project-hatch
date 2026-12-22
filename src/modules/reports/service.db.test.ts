import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { payments, tradingSessions } from '~/db/schema';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { sessionForOrder } from '~/modules/sessions/service';
import { createOrder, getOrder, placeOrder } from '~/modules/orders/service';
import { refundOrder } from '~/modules/orders/adjustments';
import { buildReport, sessionReport } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

async function order(state: 'paid' | 'awaiting_payment') {
  const session = await sessionForOrder(demo, 'b_burgers');
  const menu = await loadBrandMenu(demo, 'b_burgers');
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  const o = await createOrder(demo, { brandId: 'b_burgers', session, channel: 'kiosk', basket });
  if (state === 'paid') await t.db.insert(payments).values({ tenantId: 't_demo', brandId: 'b_burgers', orderId: o.id, tender: 'cash', amountPence: o.totalPence, state: 'completed', completedAt: new Date() });
  return { order: await placeOrder(demo, o.id, state), session };
}

describe('reports built from money (#49, A5), on a real local D1', () => {
  it('a cash refund today is in today’s cash-up; yesterday’s closed one doesn’t change', async () => {
    const { order: o, session: yesterday } = await order('paid');
    const before = await sessionReport(demo, yesterday.id);
    expect(before.cash.expectedPence).toBe(before.cash.floatPence + 850);
    // Yesterday's shift closes; today's opens.
    const hourAgo = new Date(Date.now() - 3_600_000);
    await t.db.update(tradingSessions).set({ state: 'closed', openedAt: new Date(Date.now() - 7_200_000), closedAt: hourAgo }).where(eq(tradingSessions.id, yesterday.id));
    const today = await sessionForOrder(demo, 'b_burgers');
    await refundOrder(demo, { orderId: o.id, reasonId: 'r_r_unhappy' });

    const after = await sessionReport(demo, yesterday.id);
    expect(after.cash.expectedPence).toBe(before.cash.expectedPence);
    expect(after.summary.netPence).toBe(850);
    const now = await sessionReport(demo, today.id);
    expect(now.summary.refundsPence).toBe(850);
    expect(now.cash.expectedPence).toBe(now.cash.floatPence - 850);
  });

  it('cancelling money still due is its own state and never a sale', async () => {
    const { order: o, session } = await order('awaiting_payment');
    await refundOrder(demo, { orderId: o.id, reasonId: 'r_r_unhappy' });
    expect((await getOrder(demo, o.id))?.paymentState).toBe('payment_cancelled');
    const report = await buildReport(demo, { sessionId: session.id });
    expect(report.salesOrders).toBe(0);
    expect(report.grossPence).toBe(0);
  });
});

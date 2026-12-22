import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { orders, payments, problems } from '~/db/schema';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { sessionForOrder } from '~/modules/sessions/service';
import { createOrder, getOrder, placeOrder } from '~/modules/orders/service';
import { completeTerminalPayment, settleCheckout, startTerminalPayment } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

/** A kiosk order waiting at the (simulated) card machine. */
async function atCardMachine() {
  const session = await sessionForOrder(demo, 'b_burgers');
  const menu = await loadBrandMenu(demo, 'b_burgers');
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  const order = await createOrder(demo, { brandId: 'b_burgers', session, channel: 'kiosk', basket });
  const checkout = await startTerminalPayment(demo, order);
  const payment = (await t.db.query.payments.findFirst({ where: eq(payments.id, checkout.paymentId) }))!;
  return { order, payment };
}

describe('placing paid orders (#49, A6), on a real local D1', () => {
  it('numbers orders one after another, and a repeated placing neither changes the order nor skips a number', async () => {
    const a = await atCardMachine();
    const b = await atCardMachine();
    const first = await completeTerminalPayment(demo, a.order.id, 'pay_a');
    const again = await completeTerminalPayment(demo, a.order.id, 'pay_a');
    expect(again?.number).toBe(first?.number);
    await placeOrder(demo, a.order.id, 'paid');
    const second = await completeTerminalPayment(demo, b.order.id, 'pay_b');
    expect(second?.number).toBe(first!.number! + 1);
  });

  it('a card payment completing after the order expired still sends it to the kitchen', async () => {
    const { order } = await atCardMachine();
    await t.db.update(orders).set({ paymentState: 'expired' }).where(eq(orders.id, order.id));
    const placed = await completeTerminalPayment(demo, order.id, 'pay_late');
    expect(placed?.paymentState).toBe('paid');
    expect(placed?.number).toBeGreaterThan(0);
  });

  it('a repeated webhook finishes placing an order whose payment was recorded but which never reached the kitchen', async () => {
    const { order, payment } = await atCardMachine();
    // As if the last attempt failed straight after recording the payment.
    await t.db.update(payments).set({ state: 'completed', providerPaymentId: 'pay_x' }).where(eq(payments.id, payment.id));
    const recorded = (await t.db.query.payments.findFirst({ where: eq(payments.id, payment.id) }))!;
    await settleCheckout(demo, recorded, { id: recorded.providerCheckoutId!, status: 'completed', paymentId: 'pay_x' });
    const now = await getOrder(demo, order.id);
    expect(now?.paymentState).toBe('paid');
    expect(now?.number).toBeGreaterThan(0);
  });

  it("reports money taken for an order that can't go to the kitchen", async () => {
    const { order } = await atCardMachine();
    await t.db.update(orders).set({ paymentState: 'failed' }).where(eq(orders.id, order.id));
    await completeTerminalPayment(demo, order.id, 'pay_failed');
    expect((await getOrder(demo, order.id))?.paymentState).toBe('failed');
    const reported = await t.db.select().from(problems).where(and(eq(problems.tenantId, 't_demo'), eq(problems.source, 'payments')));
    expect(reported.some((p) => p.message.includes('isn’t in the kitchen'))).toBe(true);
  });
});

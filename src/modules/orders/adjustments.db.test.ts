import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { adjustments, payments, refunds } from '~/db/schema';
import { ProviderError, type RefundResult } from '~/providers/payments/types';

/** The card provider, faked: each test says how it answers a refund. */
const provider = {
  answer: (): Promise<RefundResult> => Promise.resolve({ id: `re_${crypto.randomUUID()}`, status: 'completed' }),
  keys: [] as string[],
};
vi.mock('~/modules/payments/connections', async (real) => ({
  ...(await real<object>()),
  providerAccess: async () => ({
    provider: {
      id: 'square',
      name: 'Square',
      capabilities: {},
      refund: async (_: unknown, req: { idempotencyKey: string }) => {
        provider.keys.push(req.idempotencyKey);
        return provider.answer();
      },
    },
    access: {},
  }),
}));

const { loadBrandMenu } = await import('~/modules/catalogue/menu');
const { priceBasket } = await import('~/modules/catalogue/pricing/price-basket');
const { sessionForOrder } = await import('~/modules/sessions/service');
const { createOrder, getOrder, placeOrder } = await import('./service');
const { refundOrder, voidOrder } = await import('./adjustments');
const { refundableAmount, syncPendingRefunds } = await import('~/modules/payments/service');

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());
beforeEach(() => {
  provider.answer = () => Promise.resolve({ id: `re_${crypto.randomUUID()}`, status: 'completed' });
  provider.keys = [];
});

/** An order paid £8.50 by card through the (fake) provider, in the kitchen. */
async function paidByCard() {
  const session = await sessionForOrder(demo, 'b_burgers');
  const menu = await loadBrandMenu(demo, 'b_burgers');
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  const order = await createOrder(demo, { brandId: 'b_burgers', session, channel: 'kiosk', basket });
  await t.db.insert(payments).values({ tenantId: 't_demo', brandId: 'b_burgers', orderId: order.id, tender: 'card_terminal', amountPence: order.totalPence, provider: 'square', providerPaymentId: `pay_${order.id}`, state: 'completed', completedAt: new Date() });
  return placeOrder(demo, order.id, 'paid');
}
const refund = (orderId: string, amountPence?: number) => refundOrder(demo, { orderId, reasonId: 'r_r_unhappy', amountPence });

describe('refunds, recorded first (#49, A7), on a real local D1', () => {
  it('refunds through the provider with the refund row’s id as its key', async () => {
    const order = await paidByCard();
    await refund(order.id, 300);
    const rows = await t.db.select().from(refunds).where(eq(refunds.amountPence, 300));
    expect(provider.keys).toEqual([rows.at(-1)!.id]);
    expect(rows.at(-1)!.state).toBe('completed');
    expect(await refundableAmount(demo, order.id)).toBe(550);
    expect((await getOrder(demo, order.id))?.paymentState).toBe('part_refunded');
  });

  it('two refunds at the same moment: one goes through, the other is refused, nothing doubles', async () => {
    const order = await paidByCard();
    provider.answer = () => new Promise((r) => setTimeout(() => r({ id: `re_${crypto.randomUUID()}`, status: 'completed' }), 50));
    const results = await Promise.allSettled([refund(order.id, 600), refund(order.id, 600)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(provider.keys).toHaveLength(1);
    expect(await refundableAmount(demo, order.id)).toBe(250);
  });

  it('a refusal records nothing and says why', async () => {
    const order = await paidByCard();
    const before = (await t.db.select().from(adjustments)).length;
    provider.answer = () => Promise.reject(new ProviderError('Card expired', 400, 'rejected'));
    await expect(refund(order.id)).rejects.toThrow('Square didn\'t refund it: Card expired');
    expect((await t.db.select().from(adjustments)).length).toBe(before);
    expect(await refundableAmount(demo, order.id)).toBe(850);
    expect((await getOrder(demo, order.id))?.paymentState).toBe('paid');
    // And the order isn't left claimed: the next try works.
    provider.answer = () => Promise.resolve({ id: 're_ok', status: 'completed' });
    await refund(order.id);
    expect((await getOrder(demo, order.id))?.paymentState).toBe('refunded');
  });

  it('no answer from the provider: the refund stays recorded, and asking again later settles it with the same key', async () => {
    const order = await paidByCard();
    provider.answer = () => Promise.reject(new Error('network down'));
    await voidOrder(demo, { orderId: order.id, reasonId: 'r_v_accident' });
    const [row] = await t.db.select().from(refunds).where(eq(refunds.id, provider.keys[0]!));
    expect(row?.state).toBe('requested');
    // Still counted, so nobody can refund it again meanwhile.
    expect(await refundableAmount(demo, order.id)).toBe(0);
    await t.db.update(refunds).set({ createdAt: new Date(Date.now() - 120_000) }).where(eq(refunds.id, row!.id));
    provider.answer = () => Promise.resolve({ id: 're_found', status: 'completed' });
    await syncPendingRefunds(demo);
    expect(provider.keys).toEqual([row!.id, row!.id]);
    expect((await t.db.query.refunds.findFirst({ where: eq(refunds.id, row!.id) }))?.state).toBe('completed');
  });

  it('money still due can only be cancelled in full', async () => {
    const session = await sessionForOrder(demo, 'b_burgers');
    const menu = await loadBrandMenu(demo, 'b_burgers');
    const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
    const order = await createOrder(demo, { brandId: 'b_burgers', session, channel: 'kiosk', basket });
    await placeOrder(demo, order.id, 'awaiting_payment');
    await expect(refund(order.id, 100)).rejects.toThrow('can only be cancelled in full');
  });
});

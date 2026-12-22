import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { invoices, orders, payments, refunds, tenants } from '~/db/schema';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket } from '~/modules/catalogue/pricing/price-basket';
import { sessionForOrder } from '~/modules/sessions/service';
import { createOrder, placeOrder } from '~/modules/orders/service';
import { issueInvoices, saveBillingAccount, setInvoiceStatus } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

/** A card order of £8.50, paid, on a given business date. Returns its payment's id. */
async function paidOn(date: string) {
  const session = await sessionForOrder(demo, 'b_burgers');
  const menu = await loadBrandMenu(demo, 'b_burgers');
  const basket = priceBasket([{ variationId: 'v_classic_s', quantity: 1, modifierIds: [] }], menu.catalog, { vatRegistered: true, stock: menu.stock });
  const o = await createOrder(demo, { brandId: 'b_burgers', session, channel: 'kiosk', basket });
  const [p] = await t.db.insert(payments).values({ tenantId: 't_demo', brandId: 'b_burgers', orderId: o.id, tender: 'cash', amountPence: 850, state: 'completed', completedAt: new Date() }).returning();
  await placeOrder(demo, o.id, 'paid');
  await t.db.update(orders).set({ businessDate: date }).where(eq(orders.id, o.id));
  return p!.id;
}
const invoiceFor = (period: string) => t.db.query.invoices.findFirst({ where: and(eq(invoices.tenantId, 't_demo'), eq(invoices.period, period), eq(invoices.status, 'due')) });
// London is on GMT in winter, so these UTC times are London times.
const at = (d: string, hhmm: string) => Date.parse(`${d}T${hhmm}:00Z`);

describe('invoices (#48, B6), on a real local D1', () => {
  it('waits for the business day to turn, credits a later refund on the next invoice, reissues after a void, and charges a paused business no minimum', async () => {
    await saveBillingAccount(t.db, 't_demo', { on: true, feeBp: 1000, minimumPence: 5000, billFrom: '2026-12-01' });
    const december = await paidOn('2026-12-15');

    // 05:00 on the 1st: the day started at 04:00, but late payments get two hours. Nothing yet.
    expect(await issueInvoices(t.db, at('2027-01-01', '05:00'))).toBe(0);
    expect(await issueInvoices(t.db, at('2027-01-01', '06:30'))).toBe(1);
    const dec = (await invoiceFor('2026-12'))!;
    // A full month (billing started on the 1st): 10% of £8.50, topped up to the £50 minimum.
    expect([dec.takingsPence, dec.feePence, dec.topUpPence]).toEqual([850, 85, 4915]);
    expect(await issueInvoices(t.db, at('2027-01-01', '07:00'))).toBe(0);

    // A refund on 2 January for the December order, and £17 of January sales: January's takings are 1700 − 850.
    await t.db.insert(refunds).values({ tenantId: 't_demo', paymentId: december, amountPence: 850, state: 'completed', createdAt: new Date(at('2027-01-02', '12:00')) });
    await paidOn('2027-01-10');
    await paidOn('2027-01-11');
    // Paused when January's invoice is issued: no minimum.
    await t.db.update(tenants).set({ status: 'paused' }).where(eq(tenants.id, 't_demo'));
    expect(await issueInvoices(t.db, at('2027-02-01', '06:30'))).toBe(1);
    const jan = (await invoiceFor('2027-01'))!;
    expect([jan.takingsPence, jan.topUpPence]).toEqual([850, 0]);

    // Voided by the Console: issued again, with a new number.
    await setInvoiceStatus(t.db, 't_demo', jan.id, 'void', 'Wrong figures');
    expect(await issueInvoices(t.db, at('2027-02-01', '07:00'))).toBe(1);
    const again = (await invoiceFor('2027-01'))!;
    expect(again.id).not.toBe(jan.id);
    expect(again.number).not.toBe(jan.number);
    await t.db.update(tenants).set({ status: 'active' }).where(eq(tenants.id, 't_demo'));
  });
});

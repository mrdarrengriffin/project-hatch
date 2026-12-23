import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { devices, orderLines, orders, payments, printJobs, problems, variations } from '~/db/schema';
import { starPrinters } from '~/providers/printers/star';
import { saveOverrides } from '~/modules/settings/service';
import { printingSettings } from '~/modules/settings/groups';
import { createOrder, placeOrder } from '~/modules/orders/service';
import { previewReceipt, printerHooks, purgeOldPrintJobs, reprintOrder } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

const doc = { blocks: [{ type: 'text' as const, text: 'Hello' }] };

describe('the print queue (#51), on a real local D1', () => {
  it('gives up on a job sent too often without a confirmation, reports it, and hands out the next', async () => {
    const [printer] = await t.db
      .insert(devices)
      .values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'printer', name: 'Test printer', status: 'active', externalId: '00:11:62:00:00:01' })
      .returning();
    const [stuck] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc, state: 'sent', attempts: 3 }).returning();
    const [next] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc }).returning();
    const hooks = printerHooks(demo, starPrinters);
    const taken = await hooks.takeJob('00:11:62:00:00:01', null);
    expect(taken?.job.id).toBe(next!.id);
    const gaveUp = await t.db.query.printJobs.findFirst({ where: eq(printJobs.id, stuck!.id) });
    expect(gaveUp?.state).toBe('failed');
    const reported = await t.db.select().from(problems).where(and(eq(problems.tenantId, 't_demo'), eq(problems.source, 'printing')));
    expect(reported.some((p) => p.message.includes('without the printer confirming'))).toBe(true);
  });

  it('fails a job that can’t be laid out at once, not after retries', async () => {
    const [printer] = await t.db
      .insert(devices)
      .values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'printer', name: 'Second printer', status: 'active', externalId: '00:11:62:00:00:02' })
      .returning();
    const [job] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc, state: 'sent', attempts: 1 }).returning();
    await printerHooks(demo, starPrinters).dropJob('00:11:62:00:00:02', job!.id, 'Couldn’t be laid out for this printer', new Error('bad'));
    expect((await t.db.query.printJobs.findFirst({ where: eq(printJobs.id, job!.id) }))?.state).toBe('failed');
  });
});

describe('old print jobs (#51)', () => {
  it('drops receipts not printed within 15 minutes, says how many, and prints the fresh one', async () => {
    const [printer] = await t.db
      .insert(devices)
      .values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'printer', name: 'Night printer', status: 'active', externalId: '00:11:62:00:00:03' })
      .returning();
    const lastNight = new Date(Date.now() - 10 * 3_600_000);
    await t.db.insert(printJobs).values([
      { tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc, createdAt: lastNight },
      { tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc, createdAt: lastNight },
    ]);
    const [fresh] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc }).returning();
    const taken = await printerHooks(demo, starPrinters).takeJob('00:11:62:00:00:03', null);
    expect(taken?.job.id).toBe(fresh!.id);
    const old = await t.db.select().from(printJobs).where(and(eq(printJobs.deviceId, printer!.id), eq(printJobs.state, 'failed')));
    expect(old).toHaveLength(2);
    const reported = await t.db.select().from(problems).where(and(eq(problems.tenantId, 't_demo'), eq(problems.source, 'printing')));
    expect(reported.some((p) => p.message.includes('Night printer: 2 receipts weren’t printed within 15 minutes'))).toBe(true);
  });

  it('deletes print jobs older than a week', async () => {
    const [printer] = await t.db.select().from(devices).where(eq(devices.externalId, '00:11:62:00:00:03'));
    const [old] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'test', document: doc, createdAt: new Date(Date.now() - 8 * 86_400_000) }).returning();
    expect(await purgeOldPrintJobs(t.db)).toBeGreaterThanOrEqual(1);
    expect(await t.db.query.printJobs.findFirst({ where: eq(printJobs.id, old!.id) })).toBeUndefined();
    expect(await t.db.query.printJobs.findFirst({ where: eq(printJobs.deviceId, printer!.id) })).toBeDefined();
  });
});

describe('an order’s receipt in the admin (#53)', () => {
  it('shows what would print: the header, item codes, how it was paid; and only to its own business', async () => {
    const [v] = await t.db.select().from(variations).where(and(eq(variations.tenantId, 't_demo'), eq(variations.itemId, 'i_fries')));
    await t.db.update(variations).set({ sku: 'SID-01' }).where(eq(variations.id, v!.id));
    await saveOverrides(demo, printingSettings, 'account', 't_demo', { printSku: true, copies: 3, buzzerStart: 2 });
    const [o] = await t.db.insert(orders).values({ tenantId: 't_demo', brandId: 'b_burgers', channel: 'kiosk', number: 77, businessDate: '2026-12-23', paymentState: 'paid', subtotalPence: 350, totalPence: 350 }).returning();
    await t.db.insert(orderLines).values({ tenantId: 't_demo', orderId: o!.id, itemId: 'i_fries', variationId: v!.id, itemName: 'Fries', quantity: 1, unitPence: 350, linePence: 350 });
    await t.db.insert(payments).values({ tenantId: 't_demo', brandId: 'b_burgers', orderId: o!.id, tender: 'cash', amountPence: 350, state: 'completed' });
    const { doc } = await previewReceipt(demo, o!.id);
    const text = doc.blocks.map((b) => ('text' in b ? b.text : 'left' in b ? b.left : '')).join('|');
    for (const s of ['Demo Burgers', 'ORDER 77', 'SID-01', 'Paid in cash', 'Thanks for visiting!']) expect(text).toContain(s);
    // One copy, and nothing to beep.
    expect(doc.blocks.filter((b) => b.type === 'cut')).toHaveLength(1);
    expect(doc.blocks.some((b) => b.type === 'buzzer')).toBe(false);
    await expect(previewReceipt({ ...demo, tenantId: 't_other' }, o!.id)).rejects.toThrow();
  });
});

describe('an order booked for later (#58)', () => {
  it('prints once, when it joins the kitchen’s queue, and not when booked', async () => {
    await t.db.insert(devices).values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'printer', name: 'Later printer', status: 'active', externalId: '00:11:62:00:00:09' });
    const basket = { lines: [], subtotalPence: 900, taxPence: 0, totalPence: 900, costPence: 0, stockUsed: [] } as never;
    const o = await createOrder(demo, { brandId: 'b_burgers', session: null, collectAt: new Date(Date.now() + 3_600_000), queueAt: new Date(Date.now() + 2_700_000), channel: 'qr', customerName: 'Sam', basket });
    await placeOrder(demo, o.id, 'awaiting_payment');
    const jobs = () => t.db.select().from(printJobs).where(eq(printJobs.orderId, o.id));
    const poll = () => printerHooks(demo, starPrinters).checkedIn('00:11:62:00:00:09', (d) => d ?? {});
    expect((await poll()).job).toBeNull();
    expect(await jobs()).toEqual([]);
    // Placed a minute ago, and its time has just come.
    await t.db.update(orders).set({ placedAt: new Date(Date.now() - 60_000), queueAt: new Date(Date.now() - 1000) }).where(eq(orders.id, o.id));
    expect((await poll()).job).not.toBeNull();
    await poll();
    expect(await jobs()).toHaveLength(1);
  });
});

describe('printing a receipt again (D86)', () => {
  it('queues it on every active printer and says which are connected; never another business’s order', async () => {
    const [order] = await t.db.insert(orders).values({ tenantId: 't_demo', brandId: 'b_burgers', channel: 'kiosk', subtotalPence: 100, totalPence: 100, paymentState: 'paid', number: 901, businessDate: '2027-01-01' }).returning();
    await t.db.update(devices).set({ lastSeenAt: null }).where(and(eq(devices.tenantId, 't_demo'), eq(devices.kind, 'printer')));
    await t.db.insert(devices).values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'printer', name: 'Awake printer', status: 'active', externalId: '00:11:62:00:00:09', lastSeenAt: new Date() });
    const { printers } = await reprintOrder(demo, order!.id);
    expect(printers.filter((p) => p.online).map((p) => p.name)).toEqual(['Awake printer']);
    expect(printers.length).toBeGreaterThan(1);
    expect(await t.db.select().from(printJobs).where(eq(printJobs.orderId, order!.id))).toHaveLength(printers.length);
    const { tenants } = await import('~/db/schema');
    await t.db.insert(tenants).values({ id: 't_print', slug: 'print', name: 'Other Truck' });
    await expect(reprintOrder(await t.ctxFor('t_print'), order!.id)).rejects.toThrow();
  });
});

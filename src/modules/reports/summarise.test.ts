import { describe, expect, it } from 'vitest';
import { expectedCash, splitTestOrders, summarise, toCsv } from './summarise';

const order = (id: string, paymentState: string, totalPence: number, costPence = 0, taxPence = 0) => ({ id, paymentState, totalPence, taxPence, tipPence: 0, costPence });
const line = (orderId: string, itemName: string, quantity: number, linePence: number, costPence: number, variationName = '') => ({
  orderId,
  itemName,
  variationName,
  categoryName: 'Burgers',
  quantity,
  linePence,
  costPence,
});

const day = summarise({
  orders: [
    order('card', 'paid', 1200, 400, 200),
    order('cash', 'paid', 600, 200, 100),
    order('part', 'part_refunded', 1000, 300, 167),
    order('due', 'awaiting_cash', 450, 150),
    order('card-due', 'awaiting_card', 700, 200),
    order('window-due', 'awaiting_payment', 300, 100),
    order('void', 'voided', 850, 280),
    order('comp', 'comped', 900, 320, 150),
  ],
  payments: [
    { orderId: 'card', tender: 'card_terminal', state: 'completed', amountPence: 1200, tipPence: 100 },
    { orderId: 'cash', tender: 'cash', state: 'completed', amountPence: 600, tipPence: 0 },
    { orderId: 'part', tender: 'card_terminal', state: 'completed', amountPence: 1000, tipPence: 0 },
    { orderId: 'due', tender: 'cash', state: 'pending', amountPence: 450, tipPence: 0 },
  ],
  refunds: [{ tender: 'card_terminal', amountPence: 250, state: 'completed', order: { paymentState: 'part_refunded', totalPence: 1000, taxPence: 167 } }],
  adjustments: [
    { kind: 'void', reasonLabel: 'Accidental order', amountPence: 850 },
    { kind: 'refund', reasonLabel: 'Unsatisfied customer', amountPence: 250 },
    { kind: 'comp', reasonLabel: 'Staff meal', amountPence: 900 },
  ],
  lines: [
    line('card', 'Classic Burger', 1, 1200, 400, 'Double'),
    line('cash', 'Classic Burger', 1, 600, 200, 'Single'),
    line('part', 'Fries', 2, 1000, 300),
    line('void', 'Classic Burger', 1, 850, 280, 'Single'),
    line('comp', 'Fries', 1, 900, 320),
  ],
});

describe('summarise', () => {
  it('counts sales as orders that took money', () => {
    expect(day.orders).toBe(8);
    expect(day.salesOrders).toBe(3);
    expect(day.grossPence).toBe(2800);
    expect(day.refundsPence).toBe(250);
    expect(day.netPence).toBe(2550);
    // VAT less the refund's share of its order's VAT: 250 × 167 / 1000 ≈ 42.
    expect(day.vatPence).toBe(467 - 42);
  });

  it('works out margin on net sales after VAT and cost', () => {
    expect(day.costOfSalesPence).toBe(900);
    expect(day.marginPence).toBe(2550 - 425 - 900);
  });

  it('keeps voids, comps and cash still due apart from sales', () => {
    expect(day.voidsPence).toBe(850);
    expect(day.compsPence).toBe(900);
    expect(day.compCostPence).toBe(320);
    expect(day.cashOutstandingPence).toBe(450);
    expect(day.cardOutstandingPence).toBe(700);
    expect(day.windowOutstandingPence).toBe(300);
  });

  it('totals each tender with its refunds and tips', () => {
    expect(day.tenders).toEqual([
      { tender: 'card_terminal', takenPence: 2200, refundedPence: 250, tipsPence: 100, count: 2 },
      { tender: 'cash', takenPence: 600, refundedPence: 0, tipsPence: 0, count: 1 },
    ]);
    expect(day.tipsPence).toBe(100);
  });

  it('groups adjustments by kind and reason, voids first', () => {
    expect(day.adjustments.map((a) => [a.kind, a.reason, a.count])).toEqual([
      ['void', 'Accidental order', 1],
      ['refund', 'Unsatisfied customer', 1],
      ['comp', 'Staff meal', 1],
    ]);
  });

  it('lists items made (sales and comps, not voids), best sellers first', () => {
    expect(day.items).toEqual([
      { name: 'Classic Burger (Double)', category: 'Burgers', quantity: 1, salesPence: 1200, costPence: 400 },
      { name: 'Fries', category: 'Burgers', quantity: 3, salesPence: 1000, costPence: 620 },
      { name: 'Classic Burger (Single)', category: 'Burgers', quantity: 1, salesPence: 600, costPence: 200 },
    ]);
  });
});

describe('cash and CSV', () => {
  it('expects float + cash taken − cash refunded in the till', () => {
    expect(expectedCash(5000, day)).toBe(5600);
    expect(expectedCash(0, { tenders: [] })).toBe(0);
  });

  it('quotes CSV fields that need it', () => {
    expect(toCsv(['Item', 'Qty'], [['Fries, large', 2], ['Say "hi"', 1]])).toBe('Item,Qty\r\n"Fries, large",2\r\n"Say ""hi""",1\r\n');
    expect(toCsv(['Item', 'Change'], [['=HYPERLINK("x")', -5], ['+44', 1]])).toBe('Item,Change\r\n"\'=HYPERLINK(""x"")",-5\r\n\'+44,1\r\n');
  });
});

describe('test orders', () => {
  it('takes test-mode orders out and counts them', () => {
    const { real, testOrders } = splitTestOrders([{ ...order('a', 'paid', 500), test: false }, { ...order('b', 'paid', 700), test: true }, { ...order('c', 'paid', 300), test: false }]);
    expect(real.map((o) => o.id)).toEqual(['a', 'c']);
    expect(testOrders).toBe(1);
  });
  it('reports the count left out, and none by default', () => {
    const empty = { orders: [], payments: [], refunds: [], adjustments: [], lines: [] };
    expect(summarise({ ...empty, testOrders: 3 }).testOrders).toBe(3);
    expect(summarise(empty).testOrders).toBe(0);
  });
});

describe('the agreed definitions (#49, A5)', () => {
  const pay = (orderId: string, amountPence: number, tender = 'card_terminal') => ({ orderId, tender, state: 'completed', amountPence, tipPence: 0 });
  const refund = (amountPence: number, order: { paymentState: string; totalPence: number; taxPence?: number }, tender = 'card_terminal') => ({
    tender,
    amountPence,
    state: 'completed',
    order: { taxPence: 0, ...order },
  });
  const none = { adjustments: [], lines: [] };
  const taken = (s: ReturnType<typeof summarise>) => s.tenders.reduce((n, t) => n + t.takenPence - t.refundedPence, 0);

  it('an order paid then cancelled is neither a sale nor a refund; its money shows in and out under tenders', () => {
    const s = summarise({ ...none, orders: [order('v', 'voided', 850)], payments: [pay('v', 850)], refunds: [refund(850, { paymentState: 'voided', totalPence: 850 })] });
    expect([s.grossPence, s.refundsPence, s.netPence, s.marginPence]).toEqual([0, 0, 0, 0]);
    expect(s.tenders).toEqual([{ tender: 'card_terminal', takenPence: 850, refundedPence: 850, tipsPence: 0, count: 1 }]);
  });

  it('cancelled money that was still due is never a sale and has no tender', () => {
    const s = summarise({ ...none, orders: [order('c', 'payment_cancelled', 600)], payments: [], refunds: [] });
    expect([s.salesOrders, s.grossPence, s.netPence, s.cashOutstandingPence, s.windowOutstandingPence]).toEqual([0, 0, 0, 0, 0]);
  });

  it('a fully refunded order reports no VAT', () => {
    const s = summarise({ ...none, orders: [order('r', 'refunded', 1200, 0, 200)], payments: [pay('r', 1200)], refunds: [refund(1200, { paymentState: 'refunded', totalPence: 1200, taxPence: 200 })] });
    expect([s.netPence, s.vatPence]).toEqual([0, 0]);
  });

  it('a refund today on yesterday’s order counts today, against today’s cash; yesterday keeps its sale', () => {
    const yesterday = summarise({ ...none, orders: [order('y', 'refunded', 500)], payments: [pay('y', 500, 'cash')], refunds: [] });
    const today = summarise({ ...none, orders: [], payments: [], refunds: [refund(500, { paymentState: 'refunded', totalPence: 500 }, 'cash')] });
    expect([yesterday.netPence, expectedCash(0, yesterday)]).toEqual([500, 500]);
    expect([today.refundsPence, today.netPence, expectedCash(1000, today)]).toEqual([500, -500, 500]);
  });

  it('money taken − money given back = net, across every payment state', () => {
    const s = summarise({
      ...none,
      orders: [order('p', 'paid', 1000), order('pr', 'part_refunded', 800), order('r', 'refunded', 600), order('v', 'voided', 400), order('c', 'comped', 300), order('pc', 'payment_cancelled', 200), order('d', 'awaiting_cash', 100)],
      payments: [pay('p', 1000), pay('pr', 800, 'cash'), pay('r', 600), pay('v', 400, 'cash'), pay('c', 300), { ...pay('d', 100, 'cash'), state: 'pending' }],
      refunds: [
        refund(300, { paymentState: 'part_refunded', totalPence: 800 }, 'cash'),
        refund(600, { paymentState: 'refunded', totalPence: 600 }),
        refund(400, { paymentState: 'voided', totalPence: 400 }, 'cash'),
        refund(300, { paymentState: 'comped', totalPence: 300 }),
      ],
    });
    expect(s.netPence).toBe(1000 + 500);
    expect(taken(s)).toBe(s.netPence);
  });
});

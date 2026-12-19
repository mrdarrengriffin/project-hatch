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
  refunds: [{ paymentId: 'p', tender: 'card_terminal', amountPence: 250, state: 'completed' }],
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
    expect(day.vatPence).toBe(467);
  });

  it('works out margin on net sales after VAT and cost', () => {
    expect(day.costOfSalesPence).toBe(900);
    expect(day.marginPence).toBe(2550 - 467 - 900);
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

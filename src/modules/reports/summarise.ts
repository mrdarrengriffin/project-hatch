/**
 * Report figures from raw rows: pure, so the definitions below are tested once and every report (end of day,
 * date range, CSV) agrees.
 *
 * Agreed with the owner (#49, A5, audit #25 question 3):
 * - **Sales** are orders that took money and kept it at least in part: paid, part refunded or refunded. An order paid
 *   then cancelled or given free is neither a sale nor a refund (its money in and out still shows under tenders).
 *   Money still due that was cancelled (`payment_cancelled`) is never a sale; cash still to collect is outstanding.
 * - **Refunds count when the money left**: the refunds in a report are those made in its period (or shift), even on
 *   an earlier day's order. Item figures stay with the original order.
 * - **Gross** is the sales' total; **refunds** are completed refunds on sales; **net** = gross − refunds. So money
 *   taken − money given back (every tender) = net, whatever happened to the orders.
 * - **VAT** is the VAT inside gross, less each refund's share of its order's VAT.
 * - **Cost** counts everything that was made and handed over: sales and comps (voids were never made).
 * - **Margin** = net − VAT − cost of sales.
 * - **Test orders** (taken in test mode, D44) count in nothing: `splitTestOrders` takes them out first and
 *   the report says how many were left out.
 */

export interface ReportOrder {
  id: string;
  paymentState: string;
  totalPence: number;
  taxPence: number;
  tipPence: number;
  costPence: number;
}
export interface ReportPayment {
  orderId: string;
  tender: string;
  state: string;
  amountPence: number;
  tipPence: number;
}
/** A refund made in the report's period, with the order it belongs to (which may be from an earlier day). */
export interface ReportRefund {
  tender: string;
  amountPence: number;
  state: string;
  order: { paymentState: string; totalPence: number; taxPence: number };
}
export interface ReportAdjustment {
  kind: 'void' | 'refund' | 'comp';
  reasonLabel: string;
  amountPence: number;
}
export interface ReportLine {
  orderId: string;
  itemName: string;
  variationName: string;
  categoryName: string;
  quantity: number;
  linePence: number;
  costPence: number;
}

export interface Summary {
  orders: number;
  /** Orders taken in test mode in the same scope, not counted in any figure. */
  testOrders: number;
  salesOrders: number;
  grossPence: number;
  refundsPence: number;
  netPence: number;
  vatPence: number;
  tipsPence: number;
  costOfSalesPence: number;
  marginPence: number;
  cashOutstandingPence: number;
  /** Still to be paid on a standalone card machine (staff haven't tapped Paid). */
  cardOutstandingPence: number;
  /** Pay at the window (#1): placed, not yet paid. */
  windowOutstandingPence: number;
  compsPence: number;
  compCostPence: number;
  voidsPence: number;
  tenders: { tender: string; takenPence: number; refundedPence: number; tipsPence: number; count: number }[];
  adjustments: { kind: string; reason: string; count: number; amountPence: number }[];
  items: { name: string; category: string; quantity: number; salesPence: number; costPence: number }[];
}

const SALES = new Set(['paid', 'part_refunded', 'refunded']);
const MADE = new Set([...SALES, 'comped']);
const sum = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);

export function summarise(input: {
  orders: readonly ReportOrder[];
  payments: readonly ReportPayment[];
  refunds: readonly ReportRefund[];
  adjustments: readonly ReportAdjustment[];
  lines: readonly ReportLine[];
  /** How many test orders were left out (see `splitTestOrders`). */
  testOrders?: number;
}): Summary {
  const sales = input.orders.filter((o) => SALES.has(o.paymentState));
  const saleIds = new Set(sales.map((o) => o.id));
  const madeIds = new Set(input.orders.filter((o) => MADE.has(o.paymentState)).map((o) => o.id));
  const done = input.payments.filter((p) => p.state === 'completed');
  const refunds = input.refunds.filter((r) => r.state === 'completed');
  // A refund on an order that was cancelled or given free isn't a refund of a sale: the sale never counted.
  const saleRefunds = refunds.filter((r) => SALES.has(r.order.paymentState));

  const grossPence = sum(sales, (o) => o.totalPence);
  const refundsPence = sum(saleRefunds, (r) => r.amountPence);
  const vatPence = sum(sales, (o) => o.taxPence) - sum(saleRefunds, (r) => (r.order.totalPence ? Math.round((r.amountPence * r.order.taxPence) / r.order.totalPence) : 0));
  const costOfSalesPence = sum(sales, (o) => o.costPence);
  const netPence = grossPence - refundsPence;

  const tenders = [...new Set([...done.map((p) => p.tender), ...refunds.map((r) => r.tender)])].sort().map((tender) => {
    const paid = done.filter((p) => p.tender === tender);
    return {
      tender,
      takenPence: sum(paid, (p) => p.amountPence),
      refundedPence: sum(refunds.filter((r) => r.tender === tender), (r) => r.amountPence),
      tipsPence: sum(paid, (p) => p.tipPence),
      count: paid.length,
    };
  });

  const adjustmentMap = new Map<string, Summary['adjustments'][number]>();
  for (const a of input.adjustments) {
    const key = `${a.kind}\u0000${a.reasonLabel}`;
    const row = adjustmentMap.get(key) ?? { kind: a.kind, reason: a.reasonLabel, count: 0, amountPence: 0 };
    row.count += 1;
    row.amountPence += a.amountPence;
    adjustmentMap.set(key, row);
  }
  const kindOrder = { void: 0, refund: 1, comp: 2 } as Record<string, number>;

  const itemMap = new Map<string, Summary['items'][number]>();
  for (const l of input.lines) {
    if (!madeIds.has(l.orderId)) continue;
    const name = l.variationName ? `${l.itemName} (${l.variationName})` : l.itemName;
    const row = itemMap.get(name) ?? { name, category: l.categoryName, quantity: 0, salesPence: 0, costPence: 0 };
    row.quantity += l.quantity;
    if (saleIds.has(l.orderId)) row.salesPence += l.linePence;
    row.costPence += l.costPence;
    itemMap.set(name, row);
  }

  const comped = input.orders.filter((o) => o.paymentState === 'comped');
  return {
    orders: input.orders.length,
    testOrders: input.testOrders ?? 0,
    salesOrders: sales.length,
    grossPence,
    refundsPence,
    netPence,
    vatPence,
    tipsPence: sum(done, (p) => p.tipPence),
    costOfSalesPence,
    marginPence: netPence - vatPence - costOfSalesPence,
    cashOutstandingPence: sum(input.orders.filter((o) => o.paymentState === 'awaiting_cash'), (o) => o.totalPence),
    cardOutstandingPence: sum(input.orders.filter((o) => o.paymentState === 'awaiting_card'), (o) => o.totalPence),
    windowOutstandingPence: sum(input.orders.filter((o) => o.paymentState === 'awaiting_payment'), (o) => o.totalPence),
    compsPence: sum(comped, (o) => o.totalPence),
    compCostPence: sum(comped, (o) => o.costPence),
    voidsPence: sum(input.orders.filter((o) => o.paymentState === 'voided'), (o) => o.totalPence),
    tenders,
    adjustments: [...adjustmentMap.values()].sort((a, b) => kindOrder[a.kind]! - kindOrder[b.kind]! || b.amountPence - a.amountPence),
    items: [...itemMap.values()].sort((a, b) => b.salesPence - a.salesPence || b.quantity - a.quantity),
  };
}

/** Real orders, and how many were test orders (D44): reports count only the real ones. */
export function splitTestOrders<T extends { test?: boolean }>(orders: readonly T[]): { real: T[]; testOrders: number } {
  const real = orders.filter((o) => !o.test);
  return { real, testOrders: orders.length - real.length };
}

/** Cash that should be in the till: float + cash taken − cash given back. */
export function expectedCash(floatPence: number, summary: Pick<Summary, 'tenders'>): number {
  const cash = summary.tenders.find((t) => t.tender === 'cash');
  return floatPence + (cash ? cash.takenPence - cash.refundedPence : 0);
}

/**
 * CSV with a header row; fields quoted when needed. Text a spreadsheet would run as a formula (it starts with = + - @)
 * gets an apostrophe first, so it stays text (D75).
 */
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const cell = (v: string | number) => {
    const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

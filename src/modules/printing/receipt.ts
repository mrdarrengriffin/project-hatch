import type { Block, PrintDocument } from '~/providers/printers/document';

/**
 * Receipt layouts as printer-independent documents (D33). Pure, so tests and a future receipt editor can preview
 * them. The order receipt follows the legacy one: big order number, items with their extras, total, how it was paid.
 */

export interface ReceiptOrder {
  number: number | null;
  brandName: string;
  customerName: string;
  channel: string;
  note: string;
  placedAt: Date | null;
  paymentState: string;
  totalPence: number;
  lines: { quantity: number; name: string; linePence: number; modifiers: { listName: string; name: string }[] }[];
}

export interface ReceiptOptions {
  /** Text before the number at the top ("ORDER 42"). */
  headerTitle: string;
  showPrices: boolean;
  printNotes: boolean;
  copies: number;
  /** Beeps when the receipt starts and when it's cut; 0 for none. */
  buzzerStart: number;
  buzzerEnd: number;
}

const money = (p: number) => `£${(p / 100).toFixed(2)}`;
const when = (d: Date) =>
  d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

function paidBy(o: ReceiptOrder): Block {
  if (o.paymentState === 'awaiting_cash') return { type: 'text', text: `CASH DUE ${money(o.totalPence)}`, align: 'center', bold: true, size: 2, invert: true };
  if (o.paymentState === 'comped') return { type: 'text', text: 'COMP - NO CHARGE', align: 'center', bold: true };
  if (o.paymentState === 'refunded') return { type: 'text', text: 'REFUNDED', align: 'center', bold: true };
  return { type: 'text', text: 'Paid by card', align: 'center' };
}

export function orderReceipt(o: ReceiptOrder, opt: ReceiptOptions): PrintDocument {
  const one: Block[] = [
    { type: 'text', text: `${opt.headerTitle} ${o.number ?? ''}`.trim(), align: 'center', bold: true, size: 3 },
    ...(o.customerName ? [{ type: 'text', text: o.customerName, align: 'center', bold: true, size: 2 } as Block] : []),
    { type: 'text', text: `${o.brandName} · ${o.channel}${o.placedAt ? ` · ${when(o.placedAt)}` : ''}`, align: 'center' },
    { type: 'rule' },
  ];
  for (const l of o.lines) {
    const label = `${l.quantity} x ${l.name}`;
    one.push(opt.showPrices ? { type: 'row', left: label, right: money(l.linePence), bold: true } : { type: 'text', text: label, bold: true });
    for (const m of l.modifiers) one.push({ type: 'text', text: `  + ${m.name}` });
  }
  one.push({ type: 'rule' });
  if (opt.printNotes && o.note) one.push({ type: 'text', text: `Note: ${o.note}`, bold: true }, { type: 'rule' });
  if (opt.showPrices) one.push({ type: 'row', left: 'TOTAL', right: money(o.totalPence), bold: true, size: 2 });
  one.push(paidBy(o), { type: 'feed', lines: 2 }, { type: 'cut' });

  const blocks: Block[] = [];
  if (opt.buzzerStart) blocks.push({ type: 'buzzer', times: opt.buzzerStart });
  for (let i = 0; i < Math.max(1, opt.copies); i++) blocks.push(...one);
  if (opt.buzzerEnd) blocks.push({ type: 'buzzer', times: opt.buzzerEnd });
  return { blocks };
}

/** Printed when staff tap Test print on the KDS. */
export function testSlip(printerName: string, brandName: string): PrintDocument {
  return {
    blocks: [
      { type: 'text', text: 'Test print', align: 'center', bold: true, size: 2 },
      { type: 'text', text: `${printerName} · ${brandName}`, align: 'center' },
      { type: 'text', text: when(new Date()), align: 'center' },
      { type: 'rule' },
      { type: 'row', left: '2 x Example item', right: '£9.00' },
      { type: 'text', text: '  + Example extra' },
      { type: 'rule' },
      { type: 'text', text: 'Normal, bold, large and inverted:', align: 'left' },
      { type: 'text', text: 'Bold text', bold: true },
      { type: 'text', text: 'LARGE', size: 2, bold: true },
      { type: 'text', text: ' Inverted ', invert: true },
      { type: 'qr', data: 'https://example.com', cellSize: 4 },
      { type: 'text', text: 'If you can read this, printing works.', align: 'center' },
      { type: 'feed', lines: 2 },
      { type: 'cut' },
      { type: 'buzzer', times: 1 },
    ],
  };
}

/** Printed once when a new printer first calls in, so staff can match it on the KDS (like a kiosk's code). */
export function claimSlip(code: string): PrintDocument {
  return {
    blocks: [
      { type: 'buzzer', times: 1 },
      { type: 'text', text: 'New printer', align: 'center', bold: true, size: 2 },
      { type: 'text', text: 'Accept it in the bell on the kitchen display. Check it shows this code:', align: 'center' },
      { type: 'feed' },
      { type: 'text', text: code, align: 'center', bold: true, size: 3 },
      { type: 'feed', lines: 2 },
      { type: 'cut' },
    ],
  };
}

import { slotLabel } from '~/modules/slots/label';
import { toBitmap, type Bitmap, type Block, type PrintDocument } from '~/providers/printers/document';

/**
 * Receipt layouts as printer-independent documents (D33). Pure, so the tests and the preview (#53) lay out the
 * same thing the printer gets. The order receipt follows the legacy one: big order number, items with their extras, total, how it was paid.
 */

export interface ReceiptOrder {
  number: number | null;
  brandName: string;
  /** The business's own lines at the top and bottom (Business details): an address, a thank you. */
  header?: string;
  footer?: string;
  customerName: string;
  channel: string;
  note: string;
  placedAt: Date | null;
  /** When it's collected, for an order booked for a time (#58): "18:15 - 18:30", and the day when it isn't the day it was ordered. */
  collect?: { time: string; day?: string | null } | null;
  paymentState: string;
  /** How a paid order was paid. */
  paidWith?: 'card' | 'cash' | null;
  totalPence: number;
  lines: { quantity: number; name: string; linePence: number; sku?: string | null; modifiers: { listName: string; name: string }[] }[];
}

export interface ReceiptOptions {
  /** Text before the number at the top ("ORDER 42"). */
  headerTitle: string;
  showPrices: boolean;
  printNotes: boolean;
  /** Each item's code (SKU) under its name. */
  printSku?: boolean;
  copies: number;
  /** Beeps when the receipt starts and when it's cut; 0 for none. */
  buzzerStart: number;
  buzzerEnd: number;
  /** Open the cash drawer when a cash order prints. */
  openCashDrawer?: boolean;
  logoTop?: boolean;
  logoBottom?: boolean;
  logo?: { wide: Bitmap; narrow: Bitmap } | null;
}

const money = (p: number) => `£${(p / 100).toFixed(2)}`;
const when = (d: Date) =>
  d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

function paidBy(o: ReceiptOrder): Block {
  if (o.paymentState === 'awaiting_cash') return { type: 'text', text: `CASH DUE ${money(o.totalPence)}`, align: 'center', bold: true, size: 2, invert: true };
  if (o.paymentState === 'awaiting_payment') return { type: 'text', text: `PAY AT WINDOW ${money(o.totalPence)}`, align: 'center', bold: true, size: 2, invert: true };
  if (o.paymentState === 'awaiting_card') return { type: 'text', text: `CARD DUE ${money(o.totalPence)}`, align: 'center', bold: true, size: 2, invert: true };
  if (o.paymentState === 'comped') return { type: 'text', text: 'FREE - NO CHARGE', align: 'center', bold: true };
  if (o.paymentState === 'refunded') return { type: 'text', text: 'REFUNDED', align: 'center', bold: true };
  if (o.paymentState === 'payment_cancelled') return { type: 'text', text: 'PAYMENT CANCELLED - NO CHARGE', align: 'center', bold: true };
  if (o.paymentState === 'voided') return { type: 'text', text: 'CANCELLED', align: 'center', bold: true };
  if (['open', 'failed', 'expired'].includes(o.paymentState)) return { type: 'text', text: 'NOT PAID', align: 'center', bold: true };
  return { type: 'text', text: o.paidWith === 'cash' ? 'Paid in cash' : o.paidWith === 'card' ? 'Paid by card' : 'Paid', align: 'center' };
}

const day = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });

/** The collection time as the owner shows times, for the receipt; null for an order made there and then. */
export function collectLines(collectAt: Date | null, placedAt: Date | null, showAs: 'window' | 'time', lengthMinutes: number): ReceiptOrder['collect'] {
  if (!collectAt) return null;
  // A plain hyphen: printers don't all have the longer dash.
  return { time: slotLabel(collectAt.getTime(), showAs, lengthMinutes).replace('–', '-'), day: placedAt && day(placedAt) !== day(collectAt) ? day(collectAt) : null };
}

export function orderReceipt(o: ReceiptOrder, opt: ReceiptOptions): PrintDocument {
  const logo: Block | null = opt.logo ? { type: 'image', image: opt.logo.wide, narrow: opt.logo.narrow } : null;
  const header = o.header?.trim() ?? '';
  const footer = o.footer?.trim() ?? '';
  // A header that already names the business doesn't need it said again below.
  const from = header.toLowerCase().includes(o.brandName.toLowerCase()) ? [] : [o.brandName];
  const one: Block[] = [
    ...(logo && opt.logoTop ? [logo, { type: 'feed' } as Block] : []),
    ...(header ? [{ type: 'text', text: header, align: 'center' } as Block, { type: 'feed' } as Block] : []),
    { type: 'text', text: `${opt.headerTitle} ${o.number ?? ''}`.trim(), align: 'center', bold: true, size: 3 },
    ...(o.customerName ? [{ type: 'text', text: o.customerName, align: 'center', bold: true, size: 2 } as Block] : []),
    ...(o.collect
      ? ([
          { type: 'text', text: o.collect.day ? `COLLECT ${o.collect.day}` : 'COLLECT', align: 'center', bold: true },
          { type: 'text', text: o.collect.time, align: 'center', bold: true, size: 2 },
        ] as Block[])
      : []),
    { type: 'text', text: [...from, o.channel, ...(o.placedAt ? [`${o.collect ? 'ordered ' : ''}${when(o.placedAt)}`] : [])].join(' · '), align: 'center' },
    { type: 'rule' },
  ];
  for (const l of o.lines) {
    const label = `${l.quantity} x ${l.name}`;
    one.push(opt.showPrices ? { type: 'row', left: label, right: money(l.linePence), bold: true } : { type: 'text', text: label, bold: true });
    if (opt.printSku && l.sku) one.push({ type: 'text', text: l.sku, indent: 2 });
    for (const m of l.modifiers) one.push({ type: 'text', text: `+ ${m.name}`, indent: 2 });
  }
  one.push({ type: 'rule' });
  if (opt.printNotes && o.note) one.push({ type: 'text', text: `Note: ${o.note}`, bold: true }, { type: 'rule' });
  if (opt.showPrices) one.push({ type: 'row', left: 'TOTAL', right: money(o.totalPence), bold: true, size: 2 });
  one.push(paidBy(o));
  if (footer) one.push({ type: 'feed' }, { type: 'text', text: footer, align: 'center' });
  if (logo && opt.logoBottom) one.push({ type: 'feed' }, logo);
  one.push({ type: 'feed', lines: 2 }, { type: 'cut' });

  const blocks: Block[] = [];
  if (opt.buzzerStart) blocks.push({ type: 'buzzer', times: opt.buzzerStart });
  for (let i = 0; i < Math.max(1, opt.copies); i++) blocks.push(...one);
  if (opt.buzzerEnd) blocks.push({ type: 'buzzer', times: opt.buzzerEnd });
  return { blocks, openDrawer: !!opt.openCashDrawer && o.paymentState === 'awaiting_cash' };
}

/** A made-up order for the preview in the receipt settings (#53): a bit of everything a receipt can show. */
export function sampleOrder(business: { brandName: string; header: string; footer: string }, paymentState: 'paid' | 'awaiting_payment', collect: ReceiptOrder['collect'] = null): ReceiptOrder {
  return {
    ...business,
    number: 42,
    customerName: 'Sam',
    channel: collect ? 'Phone' : 'Kiosk',
    placedAt: new Date(),
    collect,
    note: 'Please cut the chicken burger in half, sauce on the side.',
    paymentState,
    paidWith: 'card',
    totalPence: 3280,
    lines: [
      { quantity: 1, name: 'Classic Burger (Double)', sku: 'BRG-02', linePence: 1150, modifiers: [{ listName: 'Add', name: 'Extra cheese' }, { listName: 'Add', name: 'Bacon' }] },
      { quantity: 1, name: 'Crispy Buttermilk Chicken Burger (Large)', sku: 'CHK-01', linePence: 1050, modifiers: [{ listName: 'Remove', name: 'No pickles' }] },
      { quantity: 2, name: 'Loaded Fries', sku: 'SID-04', linePence: 900, modifiers: [] },
      { quantity: 1, name: 'Cola', sku: 'DRK-01', linePence: 180, modifiers: [] },
    ],
  };
}

export interface TestSlipInfo {
  printerName: string;
  brandName: string;
  model: string;
  columns: number;
  logo?: { wide: Bitmap; narrow: Bitmap } | null;
}

/**
 * Test print (KDS and Devices, #13): a short slip that shows the printer works, prints the logo and cuts. A few
 * centimetres, so staff can use it freely.
 */
export function testSlip(t: TestSlipInfo): PrintDocument {
  return {
    blocks: [
      { type: 'buzzer', times: 1 },
      ...(t.logo ? ([{ type: 'image', image: t.logo.wide, narrow: t.logo.narrow }] as Block[]) : []),
      { type: 'text', text: 'Printer test', align: 'center', bold: true, size: 2 },
      { type: 'text', text: `${t.printerName} · ${t.brandName}`, align: 'center' },
      { type: 'text', text: `${when(new Date())} · ${t.model}`, align: 'center', small: true },
      { type: 'rule' },
      { type: 'row', left: '1 x Classic Burger', right: '£9.50' },
      { type: 'text', text: '+ Extra cheese', indent: 2 },
      { type: 'row', left: 'TOTAL', right: '£9.50', bold: true },
      { type: 'rule' },
      { type: 'text', text: 'It works.', align: 'center' },
      { type: 'feed', lines: 2 },
      { type: 'cut' },
    ],
  };
}

/** Full test page (Devices, #13): everything a receipt can use, to check a new printer and its paper. Long. */
export function fullTestPage(t: TestSlipInfo): PrintDocument {
  const { printerName, brandName, model, columns, logo } = t;
  const heading = (text: string): Block[] => [{ type: 'feed' }, { type: 'text', text, bold: true, underline: true }];
  return {
    blocks: [
      { type: 'buzzer', times: 1 },
      { type: 'text', text: 'Printer test', align: 'center', bold: true, size: 2 },
      { type: 'text', text: `${printerName} · ${brandName}`, align: 'center' },
      { type: 'text', text: `${model} · ${columns} characters a line`, align: 'center' },
      { type: 'text', text: when(new Date()), align: 'center' },
      { type: 'rule', char: '=' },

      ...heading('Text sizes'),
      { type: 'text', text: 'Normal size' },
      { type: 'text', text: 'Double', size: 2 },
      { type: 'text', text: 'Triple', size: 3 },

      ...heading('Styles'),
      { type: 'text', text: 'Bold', bold: true },
      { type: 'text', text: 'Underlined', underline: true },
      { type: 'text', text: ' Inverted ', invert: true },
      { type: 'text', text: ' BIG BOLD INVERTED ', size: 2, bold: true, invert: true },

      ...heading('Alignment'),
      { type: 'text', text: 'Left' },
      { type: 'text', text: 'Centre', align: 'center' },
      { type: 'text', text: 'Right', align: 'right' },

      ...heading('Rules'),
      { type: 'rule' },
      { type: 'rule', char: '=' },
      { type: 'rule', char: '*' },
      { type: 'rule', char: '.' },

      ...heading('Columns'),
      { type: 'row', left: '1 x Cola', right: '£1.50' },
      { type: 'row', left: '2 x Classic Burger (Double) with extra cheese', right: '£19.00' },
      { type: 'text', text: '+ Bacon', indent: 2 },
      { type: 'text', text: '+ No onions', indent: 2 },
      { type: 'row', left: 'TOTAL', right: '£20.50', bold: true, size: 2 },

      ...heading('Wrapping'),
      { type: 'text', text: 'Long notes wrap onto the next line by whole words, so a customer note like "please cut the burger in half and keep the sauce on the side" stays readable.' },

      ...heading('Characters'),
      { type: 'text', text: 'Pound £  Euro €  Café  Jalapeño  Crème brûlée  Müller' },
      { type: 'text', text: 'Quotes "straight" ‘curly’ – dash' },

      ...heading('QR code'),
      { type: 'qr', data: 'https://example.com/order/42', cellSize: 5 },

      ...heading('Barcode (Code 128)'),
      { type: 'barcode', data: 'HATCH-0042', height: 64 },

      ...heading('Small text (font B)'),
      { type: 'text', text: 'A smaller font fits half as many characters again on a line: good for allergen notes, terms or a footer.', small: true },

      ...heading('Picture'),
      { type: 'image', image: testPattern() },
      ...(logo
        ? ([{ type: 'feed' }, { type: 'image', image: logo.wide, narrow: logo.narrow }, { type: 'text', text: 'Your receipt logo', small: true, align: 'center' }] as Block[])
        : ([{ type: 'text', text: 'Add your logo in the admin (Settings, Business details) and it prints here.', small: true, align: 'center' }] as Block[])),

      ...heading('PDF417 code'),
      { type: 'pdf417', data: 'HATCH ORDER 42 PAID 20.50' },

      ...heading('Buzzer and cut'),
      { type: 'text', text: 'With a buzzer fitted it beeps once at the start and twice at the end. A cash drawer on the drawer port can open on cash orders (printing settings).' },
      { type: 'feed', lines: 2 },
      { type: 'cut' },
      { type: 'buzzer', times: 2 },
    ],
  };
}

/**
 * A picture to check image printing: a frame, diagonal stripes, a grey ramp (dithered, so it shows as dots) and a
 * solid circle. 576 dots wide; narrower paper scales it down.
 */
function testPattern(): Bitmap {
  const w = 576;
  const h = 120;
  // 4x4 ordered dither thresholds for the grey ramp.
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return toBitmap(w, h, (x, y) => {
    if (x < 4 || y < 4 || x >= w - 4 || y >= h - 4) return true;
    if (x < 180) return (x + y) % 24 < 8;
    if (x < 400) return ((x - 180) / 220) * 16 > bayer[(y % 4) * 4 + (x % 4)]!;
    return (x - 488) ** 2 + (y - 60) ** 2 < 44 ** 2;
  });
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

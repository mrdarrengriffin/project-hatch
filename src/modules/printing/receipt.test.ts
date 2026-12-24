import { describe, expect, it } from 'vitest';
import { layOut } from '~/providers/printers/document';
import { collectLines, fullTestPage, orderReceipt, sampleOrder, testSlip, type ReceiptOptions } from './receipt';

const info = { printerName: 'Counter', brandName: 'Demo Street Food', model: 'Star mC-Print2', columns: 32 };
const logo = { wide: { width: 576, height: 1, data: '' }, narrow: { width: 384, height: 1, data: '' } };

describe('test prints (#13)', () => {
  it('keeps Test print short: names, a sample line, one cut at the end', () => {
    const { blocks } = testSlip(info);
    expect(blocks.length).toBeLessThan(15);
    expect(blocks.filter((b) => b.type === 'cut')).toHaveLength(1);
    expect(blocks.at(-1)).toEqual({ type: 'cut' });
    expect(blocks).toContainEqual({ type: 'text', text: 'Counter · Demo Street Food', align: 'center' });
    expect(blocks.some((b) => b.type === 'qr' || b.type === 'barcode' || b.type === 'pdf417')).toBe(false);
  });

  it('prints the logo on the short slip when there is one', () => {
    expect(testSlip(info).blocks.some((b) => b.type === 'image')).toBe(false);
    expect(testSlip({ ...info, logo }).blocks[1]).toMatchObject({ type: 'image', image: logo.wide, narrow: logo.narrow });
  });

  it('keeps everything a receipt can use on the full test page', () => {
    const types = new Set(fullTestPage(info).blocks.map((b) => b.type));
    for (const t of ['qr', 'barcode', 'pdf417', 'image', 'row', 'rule', 'cut', 'buzzer']) expect(types).toContain(t);
  });
});

describe('the order receipt (#53)', () => {
  const opts: ReceiptOptions = { headerTitle: 'ORDER', showPrices: true, printNotes: true, copies: 1, buzzerStart: 0, buzzerEnd: 0 };
  const sample = sampleOrder({ brandName: 'Demo Burgers', header: '', footer: '' }, 'paid');
  const lines = (o: Partial<typeof sample> = {}, p: Partial<ReceiptOptions> = {}, columns = 48) =>
    layOut(orderReceipt({ ...sample, ...o }, { ...opts, ...p }), columns).flatMap((b) => ('lines' in b && Array.isArray(b.lines) ? b.lines : []));

  it('says when a booked order is collected, and the day only when it isn’t the day it was ordered (#58)', () => {
    const at = (iso: string) => new Date(iso);
    const placed = at('2026-07-10T09:05:00Z');
    expect(collectLines(null, placed, 'window', 15)).toBeNull();
    const today = collectLines(at('2026-07-10T17:15:00Z'), placed, 'window', 15);
    expect(today).toEqual({ time: '18:15 - 18:30', day: null });
    for (const columns of [48, 32]) {
      const out = lines({ collect: today, placedAt: placed }, {}, columns);
      expect(out.slice(1, 4)).toEqual(['Sam', 'COLLECT', '18:15 - 18:30']);
      expect(out.join(' ')).toMatch(/ordered 10 Jul,? 10:05/);
    }
    expect(collectLines(at('2026-07-11T17:15:00Z'), placed, 'time', 15)).toEqual({ time: '18:15', day: 'Sat 11 Jul' });
    expect(lines().join(' ')).not.toMatch(/COLLECT|ordered/);
  });

  it('prints the header and footer from Business details', () => {
    const out = lines({ header: 'Demo Burgers\n1 Market Square', footer: 'Thanks for visiting!' });
    expect(out.slice(0, 3)).toEqual(['Demo Burgers', '1 Market Square', 'ORDER 42']);
    expect(out.at(-1)).toBe('Thanks for visiting!');
    // The header names the business, so the line below doesn't again.
    expect(out.filter((l) => l.includes('Demo Burgers'))).toHaveLength(1);
    expect(lines({ header: '1 Market Square' }).some((l) => l.startsWith('Demo Burgers · Kiosk'))).toBe(true);
  });
  it('prints item codes only when asked, and only for items that have one', () => {
    expect(lines()).not.toContain('  BRG-02');
    expect(lines({}, { printSku: true })).toContain('  BRG-02');
    expect(lines({ lines: [{ ...sample.lines[0]!, sku: null }] }, { printSku: true }).filter((l) => /^ {2}[^+]/.test(l))).toEqual([]);
  });
  it('indents extras, on every line of a long one', () => {
    expect(lines()).toContain('  + Extra cheese');
    const long = lines({ lines: [{ quantity: 1, name: 'Burger', linePence: 900, modifiers: [{ listName: 'Add', name: 'Slow-cooked pulled pork with smoky sauce' }] }] }, {}, 32);
    expect(long.filter((l) => l.startsWith('  '))).toEqual(['  + Slow-cooked pulled pork with', '  smoky sauce']);
  });
  it('says how it was paid, and never "paid" for one that was not', () => {
    const last = (paymentState: string, paidWith: 'card' | 'cash' | null = null) => lines({ paymentState, paidWith }).at(-1);
    expect(last('paid', 'card')).toBe('Paid by card');
    expect(last('paid', 'cash')).toBe('Paid in cash');
    expect(last('paid')).toBe('Paid');
    expect(last('voided', 'card')).toBe('CANCELLED');
    expect(last('expired')).toBe('NOT PAID');
  });
});

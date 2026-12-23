import { describe, expect, it } from 'vitest';
import { toBitmap } from '~/providers/printers/document';
import { bitmapUrl, receiptSvg } from './receipt-svg';

describe('receiptSvg', () => {
  const text = (t: string) => ({ blocks: [{ type: 'text' as const, text: t }] });
  it("is the paper's real width, one unit a dot", () => {
    expect(receiptSvg(text('Hi'), 48)).toContain('viewBox="0 0 640 ');
    expect(receiptSvg(text('Hi'), 32)).toContain('viewBox="0 0 464 ');
  });
  it('breaks lines where the printer does', () => {
    const doc = text('Crispy Buttermilk Chicken Burger with slaw');
    expect(receiptSvg(doc, 48).match(/<text/g)).toHaveLength(1);
    expect(receiptSvg(doc, 32).match(/<text/g)).toHaveLength(2);
  });
  it("can't be broken out of by a customer's name", () => {
    const svg = receiptSvg(text('"><img src=x onerror=alert(1)>'), 48);
    expect(svg).not.toContain('<img');
    expect(svg.match(/"/g)!.length % 2).toBe(0);
  });
  it('draws a logo as a picture any browser can show', () => {
    const url = bitmapUrl(toBitmap(9, 2, (x, y) => x === 0 && y === 0));
    const bytes = Uint8Array.from(atob(url.split(',')[1]!), (c) => c.charCodeAt(0));
    expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe('BM');
    expect(bytes).toHaveLength(62 + 2 * 4);
    expect([...bytes.subarray(62)]).toEqual([0x80, 0, 0, 0, 0, 0, 0, 0]);
  });
});

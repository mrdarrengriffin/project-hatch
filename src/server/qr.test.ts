import { describe, expect, it } from 'vitest';
import { qrCode, qrSvg } from './qr';

// Each version was decoded with a QR reader while building (#29); these keep the structure from drifting.
describe('qrCode', () => {
  it('picks the smallest version that fits', () => {
    expect(qrCode('hi').version).toBe(1);
    expect(qrCode('x'.repeat(14)).version).toBe(1);
    expect(qrCode('x'.repeat(15)).version).toBe(2);
    expect(qrCode('https://demo.example.com/order').version).toBe(3);
    expect(qrCode('x'.repeat(213)).version).toBe(10);
  });

  it('refuses text too long for version 10', () => {
    expect(() => qrCode('x'.repeat(214))).toThrow(/Too long/);
  });

  it('draws the three finder patterns and the timing lines', () => {
    const { size, modules } = qrCode('https://demo.example.com/order');
    expect(size).toBe(29);
    const finder = (x0: number, y0: number) =>
      [0, 1, 2, 3, 4, 5, 6].map((y) => [0, 1, 2, 3, 4, 5, 6].map((x) => (modules[y0 + y]![x0 + x] ? 1 : 0)).join('')).join('/');
    const expected = '1111111/1000001/1011101/1011101/1011101/1000001/1111111';
    expect(finder(0, 0)).toBe(expected);
    expect(finder(size - 7, 0)).toBe(expected);
    expect(finder(0, size - 7)).toBe(expected);
    for (let i = 8; i < size - 8; i++) expect(modules[6]![i]).toBe(i % 2 === 0);
    expect(modules[size - 8]![8]).toBe(true); // the dark module
  });

  it('is the same every time', () => {
    expect(qrSvg('https://demo.example.com/order')).toBe(qrSvg('https://demo.example.com/order'));
  });

  it('makes an SVG with a quiet zone and an escaped title', () => {
    const svg = qrSvg('hi', { title: 'Order <here>' });
    expect(svg).toContain('viewBox="0 0 29 29"');
    expect(svg).toContain('<title>Order &#60;here&#62;</title>');
  });
});

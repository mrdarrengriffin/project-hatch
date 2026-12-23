import { describe, expect, it } from 'vitest';
import { renderStarPrnt, renderText } from './starprnt';

describe('text on a receipt (D75)', () => {
  const nasty = 'Sam\x07\x1b\x07\x1bd3\x9b';
  const clean = 'Sam';
  const doc = (text: string) => ({ blocks: [{ type: 'text' as const, text }, { type: 'row' as const, left: text, right: text }, { type: 'barcode' as const, data: text }] });
  const count = (bytes: Uint8Array, b: number) => bytes.filter((x) => x === b).length;

  it('never carries a printer command', () => {
    const [bad, good] = [renderStarPrnt(doc(nasty), 32), renderStarPrnt(doc(clean), 32)];
    expect(count(bad, 0x07)).toBe(0);
    expect(count(bad, 0x1b)).toBe(count(good, 0x1b));
    expect([...renderText(doc(nasty), 32)].filter((b) => b < 0x20 && b !== 0x0a)).toEqual([]);
  });

  it('keeps accents, pounds and emoji', () => {
    expect(new TextDecoder().decode(renderText({ blocks: [{ type: 'text', text: 'Zoë £5 🌮' }] }, 32))).toContain('Zoë £5 🌮');
  });
});

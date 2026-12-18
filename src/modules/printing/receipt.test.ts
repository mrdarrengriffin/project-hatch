import { describe, expect, it } from 'vitest';
import { fullTestPage, testSlip } from './receipt';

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

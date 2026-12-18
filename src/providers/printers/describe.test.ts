import { describe, expect, it } from 'vitest';
import { PRINTER_PROVIDERS } from '.';
import { printerCapabilityLabels } from './describe';

describe('printer makes in words', () => {
  it('lists what Star printers can do', () => {
    expect(printerCapabilityLabels(PRINTER_PROVIDERS.star.capabilities)).toEqual(['58 and 80 mm paper', 'Logo', 'Buzzer', 'Cash drawer', 'Cuts the paper', 'Paper and cover alerts']);
  });

  it('leaves out what a make cannot do', () => {
    const plain = { connects: 'relay' as const, paperWidthsMm: [80], logo: false, buzzer: false, cashDrawer: false, cut: false, status: false, claim: 'printed-code' as const };
    expect(printerCapabilityLabels(plain)).toEqual(['80 mm paper']);
  });
});

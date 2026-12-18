import { describe, expect, it } from 'vitest';
import { capabilityLabels } from './describe';

describe('card provider capability labels (D49)', () => {
  it('says what a full card machine provider does', () => {
    const labels = capabilityLabels({ connect: 'oauth', testMode: true, cardMachines: { level: 'full', pairing: 'code', cancel: true, tipping: true, health: true }, refunds: 'api' });
    expect(labels).toEqual(['Sends the amount to the card machine', 'Knows straight away when it’s paid', 'Tips on the card machine', 'Battery and signal', 'Refunds from Hatch', 'Test mode']);
  });

  it('says a standalone card machine needs the amount keyed in and refunds on the machine', () => {
    const labels = capabilityLabels({ connect: 'none', testMode: false, cardMachines: { level: 'standalone', pairing: 'none', cancel: false, tipping: false, health: false }, refunds: 'manual' });
    expect(labels).toEqual(['Staff key in the amount', 'Refunds on the card machine']);
  });
});

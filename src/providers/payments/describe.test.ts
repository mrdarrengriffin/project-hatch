import { describe, expect, it } from 'vitest';
import { capabilityLabels } from './describe';
import { need } from './need';
import { standalone } from './standalone';

describe('card provider capability labels (D49)', () => {
  it('says what a full card machine provider does', () => {
    const labels = capabilityLabels({ connect: 'oauth', testMode: true, cardMachines: { level: 'full', pairing: 'code', cancel: true, tipping: true, health: true }, refunds: 'api' });
    expect(labels).toEqual(['Sends the amount to the card machine', 'Knows straight away when it’s paid', 'Tips on the card machine', 'Battery and signal', 'Refunds from Hatch', 'Test mode']);
  });

  it('says a standalone card machine needs the amount keyed in and refunds on the machine', () => {
    expect(capabilityLabels(standalone.capabilities)).toEqual(['Staff key in the amount', 'Staff tap Paid in Hatch', 'Refunds on the card machine']);
  });
});

describe('standalone card machine provider (D49)', () => {
  it('has none of the optional abilities and needs no account', () => {
    expect(standalone.capabilities.connect).toBe('none');
    expect(standalone.available('production')).toBe(true);
    for (const ability of ['authorizeUrl', 'startCheckout', 'refund', 'createPairingCode', 'health', 'webhook'] as const) expect(standalone[ability]).toBeUndefined();
  });

  it('explains plainly when core asks it for something it cannot do', () => {
    expect(() => need(standalone, 'startCheckout')).toThrow('Standalone card machine can’t do that from Hatch.');
  });
});

import type { PaymentProvider } from '../types';

/**
 * A standalone card machine (D49): any card machine, with no link to Hatch. Staff key the amount into it and tap Paid
 * in Hatch once the card goes through, like cash; refunds are made on the machine and recorded in Hatch. No account to
 * connect, no API calls, no webhooks: it has none of the optional abilities.
 */
export const standalone: PaymentProvider = {
  id: 'standalone',
  name: 'Standalone card machine',
  description: 'Any card machine. Staff key in the amount, then tap Paid in Hatch. Refunds are made on the machine.',
  capabilities: {
    connect: 'none',
    testMode: false,
    cardMachines: { level: 'standalone', pairing: 'none', cancel: false, tipping: false, health: false },
    refunds: 'manual',
  },
  available: () => true,
  missingConfig: () => [],
  testDevices: [],
};

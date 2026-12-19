import type { Capabilities } from './types';

/** What a provider can do, in short phrases for the list of card providers (D49). */
export function capabilityLabels(c: Capabilities): string[] {
  const out: string[] = [];
  const m = c.cardMachines;
  if (m) {
    if (m.level === 'standalone') out.push('Staff key in the amount', 'Staff tap Paid in Hatch');
    else out.push('Sends the amount to the card machine', m.level === 'full' ? 'Knows straight away when it’s paid' : 'Checks when it’s paid');
    if (m.tipping) out.push('Tips on the card machine');
    if (m.health) out.push('Battery and signal');
  }
  out.push(c.refunds === 'api' ? 'Refunds from Hatch' : 'Refunds on the card machine');
  if (c.testMode) out.push('Test mode');
  return out;
}

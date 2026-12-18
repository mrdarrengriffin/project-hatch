import type { PrinterCapabilities } from './types';

/** What a make of printer can do, in short phrases for Add a printer (like card providers' in D49). */
export function printerCapabilityLabels(c: PrinterCapabilities): string[] {
  const out: string[] = [];
  if (c.paperWidthsMm.length) out.push(`${c.paperWidthsMm.join(' and ')} mm paper`);
  if (c.logo) out.push('Logo');
  if (c.buzzer) out.push('Buzzer');
  if (c.cashDrawer) out.push('Cash drawer');
  if (c.cut) out.push('Cuts the paper');
  if (c.status) out.push('Paper and cover alerts');
  return out;
}

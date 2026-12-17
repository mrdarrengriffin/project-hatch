/** VAT rates are stored in basis points (hundredths of a percent): 20% is 2000, 5% is 500. Screens show percent. */

/** "20", "20%", "5.5" → basis points, or null if it isn't a rate from 0 to 100% with at most two decimals. */
export function percentToBp(raw: string): number | null {
  const text = raw.trim().replace(/%$/, '').trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  const bp = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return bp <= 10_000 ? bp : null;
}

/** 2000 → "20", 550 → "5.5", 0 → "0". */
export function bpToPercent(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = String(bp % 100).padStart(2, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/**
 * Sales (#19, D61): a sale price per size, and an optional end on the dish after which the usual prices come back by
 * themselves. Pure, so the menu loader (which prices everything, kiosk and checkout alike) and the tests share it.
 */

/**
 * How long after a sale ends checkout still honours it: a customer who saw the sale price on the kiosk pays it, even if
 * the end passes while they order. Comfortably longer than one order; the kiosk shows the usual prices to the next
 * customer (it refreshes at the end once nobody is ordering).
 */
export const SALE_GRACE_MS = 30 * 60_000;

/** Whether a dish's sale is on at `now`: no end set, or the end still ahead. */
export const saleOn = (endsAt: number | null, now: number) => endsAt === null || endsAt > now;

/** What a size sells for now, and its usual price when that's on sale (else null). */
export function priceNow(v: { pricePence: number; salePricePence: number | null }, endsAt: number | null, now: number): { pricePence: number; wasPence: number | null } {
  const sale = v.salePricePence;
  if (sale === null || sale >= v.pricePence || !saleOn(endsAt, now)) return { pricePence: v.pricePence, wasPence: null };
  return { pricePence: sale, wasPence: v.pricePence };
}

/** The most a customer saves on one of the dish's sizes, and whether that differs between sizes ("up to"). */
export function saving(sizes: { pricePence: number; wasPence: number | null }[]): { pence: number; upTo: boolean } | null {
  const saved = sizes.filter((s) => s.wasPence !== null).map((s) => s.wasPence! - s.pricePence);
  if (!saved.length) return null;
  return { pence: Math.max(...saved), upTo: new Set(saved).size > 1 || saved.length < sizes.length };
}

const londonDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const londonClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true });

/** "3pm" or "3:30pm" when the sale ends later today (London); null for no end or another day. */
export function endsToday(endsAt: number | null, now: number): string | null {
  if (endsAt === null || endsAt <= now || londonDay.format(endsAt) !== londonDay.format(now)) return null;
  const parts = Object.fromEntries(londonClock.formatToParts(endsAt).map((p) => [p.type, p.value]));
  return `${parts.hour}${parts.minute === '00' ? '' : `:${parts.minute}`}${String(parts.dayPeriod).toLowerCase().replace(/\W/g, '')}`;
}

/** The kiosk's words under a dish on sale, in two parts it translates separately: "Save £1.50" and "ends 3pm" (or null). */
export function saleWords(sizes: { pricePence: number; wasPence: number | null }[], endsAt: number | null, now: number, money: (p: number) => string): { save: string; ends: string | null } | null {
  const s = saving(sizes);
  if (!s) return null;
  const ends = endsToday(endsAt, now);
  return { save: `Save ${s.upTo ? 'up to ' : ''}${money(s.pence)}`, ends: ends ? `ends ${ends}` : null };
}

/** How several dishes are put on sale at once from the Items list (#37). */
export type SaleCut = { kind: 'percent'; percent: number } | { kind: 'off'; pence: number } | { kind: 'price'; pence: number };

/**
 * A size's sale price for a cut, or null when the cut doesn't make it cheaper (nothing off, or nothing left to pay).
 * Percentages round to the nearest penny. "New price" is one price, so it only suits dishes with one size (the caller
 * checks).
 */
export function salePriceFor(pricePence: number, cut: SaleCut): number | null {
  const sale = cut.kind === 'percent' ? Math.round((pricePence * (100 - cut.percent)) / 100) : cut.kind === 'off' ? pricePence - cut.pence : cut.pence;
  return sale > 0 && sale < pricePence ? sale : null;
}

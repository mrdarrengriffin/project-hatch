/**
 * Hatch's fee (#26, D57, D62), pure so the invoice job, the admin's "so far this month" and the tests agree.
 * Money in pence, rates in basis points; amounts round half up to the penny.
 */

const ofBp = (pence: number, bp: number) => Math.round((pence * bp) / 10_000);

export interface FeeTerms {
  /** The business's fee, a share of takings. */
  feeBp: number;
  /** Topped up to this in a full month; null for none. */
  minimumPence: number | null;
  /** Hatch's VAT rate (0 until registered). */
  vatBp: number;
}

export interface MonthFigures {
  takingsPence: number;
  feePence: number;
  /** What brings the fee up to the minimum (0 when it's met, there's none, or it's a part month). */
  topUpPence: number;
  vatPence: number;
  totalPence: number;
}

/**
 * The month's invoice figures. Takings: everything paid through Hatch after refunds (card and cash alike, test orders
 * and tips left out), never below 0. The minimum isn't applied to a part month (the month billing started).
 */
export function monthFigures(takingsPence: number, terms: FeeTerms, partMonth: boolean): MonthFigures {
  const takings = Math.max(0, takingsPence);
  const feePence = ofBp(takings, terms.feeBp);
  const topUpPence = !partMonth && terms.minimumPence !== null && feePence < terms.minimumPence ? terms.minimumPence - feePence : 0;
  const vatPence = ofBp(feePence + topUpPence, terms.vatBp);
  return { takingsPence: takings, feePence, topUpPence, vatPence, totalPence: feePence + topUpPence + vatPence };
}

/** "2026-12" → its first and last business dates. */
export function monthDates(period: string): { first: string; last: string } {
  const [y, m] = period.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { first: `${period}-01`, last: `${period}-${String(days).padStart(2, '0')}` };
}

/** The month before a business date's month: "2027-01-01" → "2026-12". */
export function previousMonth(date: string): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * The dates a month's invoice covers for a business billed from `billFrom`: from the later of the month's first day and
 * `billFrom`, to its last day. Null when billing starts after the month.
 */
export function billedDates(period: string, billFrom: string): { from: string; to: string; partMonth: boolean } | null {
  const { first, last } = monthDates(period);
  if (billFrom > last) return null;
  return billFrom > first ? { from: billFrom, to: last, partMonth: true } : { from: first, to: last, partMonth: false };
}

export type InvoiceStatus = 'due' | 'paid' | 'void';

/** Due and past its due date. */
export const isOverdue = (status: InvoiceStatus, dueAt: number, now: number) => status === 'due' && now > dueAt;

/** Invoice numbers run in one sequence across Hatch: "HATCH-000042". */
export const invoiceNumber = (n: number) => `HATCH-${String(n).padStart(6, '0')}`;

/** Days to pay. */
export const DUE_DAYS = 14;

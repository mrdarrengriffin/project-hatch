import type { ReasonKind } from '~/modules/orders/schema';

/**
 * What every new business starts with (issue #12), so the kiosk, KDS and admin work from the first sign-in. The owner
 * can change all of it in Settings. Same values as the demo seed.
 */
export const DEFAULT_STATUSES = [
  { name: 'New', colour: '#f59e0b', alerting: true, closed: false },
  { name: 'Preparing', colour: '#dc2626', alerting: false, closed: false },
  { name: 'Ready to collect', colour: '#16a34a', alerting: false, closed: false },
  { name: 'Collected', colour: '#0f172a', alerting: false, closed: true },
] as const;

export const DEFAULT_REASONS: readonly { kind: ReasonKind; label: string }[] = [
  { kind: 'void', label: 'Accidental order' },
  { kind: 'void', label: 'Customer cancelled' },
  { kind: 'void', label: 'Cash not paid' },
  { kind: 'refund', label: 'Unsatisfied customer' },
  { kind: 'refund', label: 'Wrong item made' },
  { kind: 'refund', label: 'Staff meal' },
  { kind: 'comp', label: 'Complimentary' },
  { kind: 'waste', label: 'Dropped / spoiled' },
  { kind: 'waste', label: 'Out of date' },
];

export const DEFAULT_TAX_RATES = [
  { name: 'Standard (20%)', rateBp: 2000 },
  { name: 'Zero (0%)', rateBp: 0 },
] as const;

/** Sort numbers per kind, starting at 1, in list order. */
export function sortWithinKind<T extends { kind: string }>(rows: readonly T[]): (T & { sort: number })[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const n = (seen.get(r.kind) ?? 0) + 1;
    seen.set(r.kind, n);
    return { ...r, sort: n };
  });
}

import { londonHour } from '~/server/time';

/**
 * Today at a glance (issue #28): today's figures for one brand, beside the same weekday last week up to the same time
 * of day, so "+12% on last Friday" compares like with like. Pure, so it can be tested; `todayGlance` in the service reads
 * the orders.
 */

export interface DayOrder {
  paymentState: string;
  totalPence: number;
  /** When it was placed (or created, for an order never placed). */
  at: Date;
}

export interface DayFigures {
  /** Orders that weren't voided. */
  count: number;
  /** Paid, and part refunded (as taken). */
  takingsPence: number;
  cashDuePence: number;
  cardDuePence: number;
  windowDuePence: number;
  /** Orders placed in each hour of the day, London clock (0–23). */
  byHour: number[];
}

const PAID = new Set(['paid', 'part_refunded']);

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });

/**
 * Minutes into the trading day at a moment, counted from 4am London (the usual start of a business day), so an order
 * at half past midnight comes after one at 11pm.
 */
function dayMinutes(at: Date): number {
  const [h, m] = clock.format(at).split(':').map(Number);
  return (h! * 60 + m! - 240 + 1440) % 1440;
}

/** A day's figures; with `upTo`, only orders placed by that time of day (London clock). */
export function dayFigures(orders: readonly DayOrder[], upTo?: Date): DayFigures {
  const limit = upTo ? dayMinutes(upTo) : Infinity;
  const kept = orders.filter((o) => o.paymentState !== 'voided' && dayMinutes(o.at) <= limit);
  const sum = (f: (o: DayOrder) => boolean) => kept.filter(f).reduce((s, o) => s + o.totalPence, 0);
  const byHour = Array.from({ length: 24 }, () => 0);
  for (const o of kept) byHour[londonHour(o.at.getTime())]!++;
  return {
    count: kept.length,
    takingsPence: sum((o) => PAID.has(o.paymentState)),
    cashDuePence: sum((o) => o.paymentState === 'awaiting_cash'),
    cardDuePence: sum((o) => o.paymentState === 'awaiting_card'),
    windowDuePence: sum((o) => o.paymentState === 'awaiting_payment'),
    byHour,
  };
}

/** The same weekday a week before a YYYY-MM-DD date. */
export function weekBefore(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7);
  return d.toISOString().slice(0, 10);
}

/** A change as "+12%" / "−8%", or null when there's nothing to compare with. */
export function percentChange(now: number, before: number): string | null {
  if (before <= 0) return null;
  const p = Math.round(((now - before) / before) * 100);
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%`;
}

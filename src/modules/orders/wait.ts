/**
 * Estimated waiting time (issue #16, D59): a starting time plus a little for every order already waiting. Replaying
 * real trading showed the queue is what drives the wait, and this beat both one fixed time and a recent average.
 * The two numbers are typed by staff, or learned from the truck's own recent orders. Pure, so it can be tested.
 */

export interface WaitModel {
  /** Minutes for an order when nothing else is waiting. */
  baseMinutes: number;
  /** Extra minutes for each order already waiting. */
  perOrderMinutes: number;
}

/** Minutes until an order placed now is ready, with `waiting` orders ahead of it. */
export function estimateMinutes(model: WaitModel, waiting: number): number {
  return model.baseMinutes + model.perOrderMinutes * Math.max(0, waiting);
}

/** The estimate as customers see it: a 5-minute band, so it doesn't jump with every order. */
export function waitText(minutes: number): string {
  if (minutes < 5) return 'Under 5 minutes';
  if (minutes >= 60) return 'Over an hour';
  const low = Math.floor(minutes / 5) * 5;
  return `About ${low}–${low + 5} minutes`;
}

export interface MadeOrder {
  placedAt: number;
  readyAt: number;
}

/** Fewer finished orders than this in the window, and the staff numbers are used instead. */
export const MIN_SAMPLES = 50;
/** Waits longer than this are left out: an order forgotten on the screen, not a real wait. */
const LONGEST_MINUTES = 90;

/**
 * Each finished order as (orders waiting when it was placed, minutes it took). Orders placed before it and not yet
 * ready at that moment were waiting; only finished orders are known, so the count is a slight undercount at the
 * edges of the window, which doesn't matter over weeks.
 */
export function samplesFrom(made: MadeOrder[]): { waiting: number; minutes: number }[] {
  const ok = made.filter((o) => o.readyAt > o.placedAt && o.readyAt - o.placedAt <= LONGEST_MINUTES * 60_000).sort((a, b) => a.placedAt - b.placedAt);
  const readyTimes = ok.map((o) => o.readyAt).sort((a, b) => a - b);
  let readyBefore = 0;
  return ok.map((o, placedBefore) => {
    while (readyBefore < readyTimes.length && readyTimes[readyBefore]! <= o.placedAt) readyBefore++;
    return { waiting: Math.max(0, placedBefore - readyBefore), minutes: (o.readyAt - o.placedAt) / 60_000 };
  });
}

const half = (n: number) => Math.round(n * 2) / 2;

/**
 * The two numbers that best fit past orders (least squares), rounded to half minutes and kept sensible; null with too
 * few orders to say.
 */
export function fitWait(samples: { waiting: number; minutes: number }[]): WaitModel | null {
  if (samples.length < MIN_SAMPLES) return null;
  const n = samples.length;
  const mx = samples.reduce((s, x) => s + x.waiting, 0) / n;
  const my = samples.reduce((s, x) => s + x.minutes, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const { waiting, minutes } of samples) {
    sxx += (waiting - mx) ** 2;
    sxy += (waiting - mx) * (minutes - my);
  }
  // A queue that never forms, or a fit that says more orders means a shorter wait: just the average.
  let per = sxx > 0 ? sxy / sxx : 0;
  if (per < 0) per = 0;
  per = Math.min(per, 10);
  const base = Math.min(Math.max(my - per * mx, 1), 60);
  return { baseMinutes: half(base), perOrderMinutes: half(per) };
}

/** Status ids that count as made: the ready status (the last one before a closed one, as on the KDS) and after. */
export function madeStatusIds(statuses: { id: string; sort: number; closed: boolean }[]): Set<string> {
  const sorted = [...statuses].sort((a, b) => a.sort - b.sort);
  const ready = sorted.filter((s) => !s.closed).at(-1);
  return new Set(sorted.filter((s) => s.closed || (ready && s.sort >= ready.sort)).map((s) => s.id));
}

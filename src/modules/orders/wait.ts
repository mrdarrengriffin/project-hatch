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

/**
 * Status ids that count as made: the closed ones (agreed in #25, question 7). An order is waiting until it's handed
 * over; "the last open status" used to count, but with New, Preparing, Collected that was Preparing, so ten orders on
 * the grill read as no wait (#50, B4).
 */
export function madeStatusIds(statuses: { id: string; sort: number; closed: boolean }[]): Set<string> {
  return new Set(statuses.filter((s) => s.closed).map((s) => s.id));
}

export type BusyLevel = 'quiet' | 'normal' | 'busy';
export type ShowBusy = 'always' | 'steady' | 'busyOnly' | 'never';

/** "in about 10–15 minutes", for the badge's sentence and the order number screen. */
export function waitPhrase(minutes: number): string {
  if (minutes < 5) return 'in under 5 minutes';
  if (minutes >= 60) return 'in over an hour';
  const low = Math.floor(minutes / 5) * 5;
  return `in about ${low}–${low + 5} minutes`;
}

export interface BadgeSettings {
  showBusy: ShowBusy;
  showWait: boolean;
  quietBelowMinutes: number;
  busyFromMinutes: number;
  quietHeadline: string;
  normalHeadline: string;
  busyHeadline: string;
  /** The Busy switch's headline. */
  busyMessage: string;
}

export interface Badge {
  level: BusyLevel;
  headline: string;
  /** "You should have your order in about 10–15 minutes."; null when the time isn't shown. */
  sentence: string | null;
  /** For the order number screen: "Ready in about 10–15 minutes"; null when the time isn't shown. */
  readyIn: string | null;
}

/** How busy a wait of so many minutes is. */
export function levelFor(minutes: number, s: Pick<BadgeSettings, 'quietBelowMinutes' | 'busyFromMinutes'>): BusyLevel {
  if (minutes >= s.busyFromMinutes) return 'busy';
  return minutes < s.quietBelowMinutes ? 'quiet' : 'normal';
}

/**
 * The kiosk's busy badge (#16, D59), or null when there's nothing to show. The Busy switch overrides everything: red,
 * its own message, no time (staff say it's hectic, so a number could be wrong). Otherwise the level comes from the
 * estimate, shown always, when steady or busy, only when busy, or never.
 */
export function busyBadge(minutes: number, switchedOn: boolean, s: BadgeSettings): Badge | null {
  if (switchedOn) return { level: 'busy', headline: s.busyMessage || 'We’re busier than usual.', sentence: 'Thanks for your patience.', readyIn: null };
  if (s.showBusy === 'never') return null;
  const level = levelFor(minutes, s);
  if (s.showBusy === 'busyOnly' && level !== 'busy') return null;
  if (s.showBusy === 'steady' && level === 'quiet') return null;
  const headline = { quiet: s.quietHeadline, normal: s.normalHeadline, busy: s.busyHeadline }[level];
  const phrase = waitPhrase(minutes);
  return {
    level,
    headline,
    sentence: s.showWait ? `You should have your order ${phrase}.` : null,
    readyIn: s.showWait ? `Ready ${phrase}` : null,
  };
}

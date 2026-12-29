import { londonTime } from '~/server/time';

/**
 * The day as a bar (#71, D94): the hours you planned, when you were open, pauses, and now. Pure; `todayBar` in
 * `./today.ts` reads it all.
 */
export interface Span {
  from: number;
  to: number;
}
export interface PlannedOpening extends Span {
  locationId: string;
  place: string;
}
export interface Shift {
  opened: number;
  /** Null while it's still going. */
  closed: number | null;
  events: readonly { kind: string; at: number }[];
  /** When a pause going on now ends by itself. */
  pausedUntil: number | null;
}
export interface DayBar extends Span {
  hours: Span[];
  open: Span[];
  paused: Span[];
  /** Times written under the bar. */
  marks: number[];
  now: number;
}

const HALF = 30 * 60_000;

/** Overlapping spans as one, in order. */
export function merge(spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].filter((x) => x.to > x.from).sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && s.from <= last.to) last.to = Math.max(last.to, s.to);
    else out.push({ from: s.from, to: s.to });
  }
  return out;
}

/** A shift's pauses. One left running ends when it was due to, or when the shift does, or is still going. */
export function pausesIn(shift: Shift, now: number): Span[] {
  const out: Span[] = [];
  let since: number | null = null;
  for (const e of [...shift.events].sort((a, b) => a.at - b.at)) {
    if (e.kind === 'paused') since ??= e.at;
    else if (since !== null && (e.kind === 'resumed' || e.kind === 'closed' || e.kind === 'auto_closed')) {
      out.push({ from: since, to: e.at });
      since = null;
    }
  }
  if (since !== null) out.push({ from: since, to: shift.closed ?? Math.max(now, shift.pausedUntil ?? 0) });
  return out;
}

/** Null when there's nothing to draw: no hours today, and nobody has opened. */
export function dayBar(planned: readonly Span[], shifts: readonly Shift[], now: number): DayBar | null {
  const hours = merge(planned);
  const open = merge(shifts.map((s) => ({ from: s.opened, to: s.closed ?? now })));
  const paused = merge(shifts.flatMap((s) => pausesIn(s, now)));
  if (!hours.length && !shifts.length) return null;
  const ends = [now, ...[...hours, ...open, ...paused].flatMap((s) => [s.from, s.to]), ...shifts.map((s) => s.opened)];
  const from = Math.floor(Math.min(...ends) / HALF) * HALF - HALF, to = Math.ceil(Math.max(...ends) / HALF) * HALF + HALF;
  // The hours' own times; without any, when it opened. Ones too close to read are left out.
  const marks: number[] = [];
  for (const m of (hours.length ? hours : open).flatMap((s) => (hours.length ? [s.from, s.to] : [s.from]))) if (!marks.length || m - marks.at(-1)! >= (to - from) * 0.09) marks.push(m);
  return { from, to, hours, open, paused, marks, now };
}

/** How many of these times fall in each half hour of the bar. */
export function perHalfHour(bar: Span, times: readonly number[]): number[] {
  const out = Array.from({ length: Math.round((bar.to - bar.from) / HALF) }, () => 0);
  for (const t of times) {
    const i = Math.floor((t - bar.from) / HALF);
    if (i >= 0 && i < out.length) out[i]!++;
  }
  return out;
}

/** "45 min", "1 h 25 min". */
export function howLong(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** The opening going on now, or the next one today. */
export const openingFor = (planned: readonly PlannedOpening[], now: number): PlannedOpening | null =>
  [...planned].sort((a, b) => a.from - b.from).find((o) => o.to > now) ?? null;

/** Where we are in the day, in words. `here` is where they're trading, if they are. */
export function dayWords(planned: readonly PlannedOpening[], open: boolean, now: number, here: string | null = null): string {
  if (!planned.length) return 'No hours set for today';
  const spans = merge(planned), current = spans.find((s) => s.from <= now && now < s.to), next = spans.find((s) => s.from > now);
  if (open) {
    if (current) return `${howLong(current.to - now)} left, until ${londonTime(current.to)}`;
    const before = spans.findLast((s) => s.to <= now);
    return before ? `${howLong(now - before.to)} past your closing time, ${londonTime(before.to)}` : `Your hours start at ${londonTime(next!.from)}`;
  }
  const at = openingFor(planned, now), where = at && at.locationId !== here && new Set(planned.map((o) => o.locationId)).size > 1 ? ` at ${at.place}` : '';
  if (current) return `Your hours started at ${londonTime(current.from)}${where}`;
  return next ? `Your hours start at ${londonTime(next.from)}${where}, in ${howLong(next.from - now)}` : 'No more hours today';
}

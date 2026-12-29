const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const slotClock = (ms: number) => clock.format(ms);

const dayParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });

/** The London day of a time, always written the same way: "Fri 2 Jan". `translate()` knows this form. */
export function slotDay(ms: number): string {
  const p = Object.fromEntries(dayParts.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day} ${p.month!.slice(0, 3)}`;
}

/** A collection time as the owner shows them: "18:15 – 18:30", or "18:15". Safe in the browser. */
export const slotLabel = (start: number, showAs: 'window' | 'time', lengthMinutes: number) =>
  showAs === 'time' ? slotClock(start) : `${slotClock(start)} – ${slotClock(start + lengthMinutes * 60_000)}`;

/** The same with its day, when that isn't today: "Fri 2 Jan, 18:15 – 18:30". */
export const slotWhen = (start: number, showAs: 'window' | 'time', lengthMinutes: number, now = Date.now()) =>
  `${slotDay(start) === slotDay(now) ? '' : `${slotDay(start)}, `}${slotLabel(start, showAs, lengthMinutes)}`;

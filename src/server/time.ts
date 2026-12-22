const londonDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The trading day a moment belongs to, as YYYY-MM-DD in Europe/London. With `dayStartsAt` (the business's "Business
 * day starts at", e.g. "04:00"), a moment before that time on the London clock belongs to the day before, so a shift
 * past midnight stays one day (#50, A4).
 */
export function businessDate(at: Date = new Date(), dayStartsAt = '00:00'): string {
  const date = londonDate.format(at);
  if (dayStartsAt === '00:00') return date;
  const p = partsAt(at.getTime());
  if (`${p.hour}:${p.minute}` >= dayStartsAt) return date;
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

const londonParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function partsAt(ms: number): Record<string, string> {
  return Object.fromEntries(londonParts.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
}

/** How far London's clock is ahead of UTC at a moment: 0 in winter, an hour in summer. */
function londonOffset(ms: number): number {
  const p = partsAt(ms);
  return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) - Math.floor(ms / 1000) * 1000;
}

/**
 * A London date and time as typed in a `datetime-local` field ("2026-12-20T22:00") → UTC milliseconds, or null if it
 * isn't one. A time the clocks skip in spring comes out an hour later.
 */
export function fromLondonInput(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const asUtc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  if (Number.isNaN(asUtc)) return null;
  return asUtc - londonOffset(asUtc - londonOffset(asUtc));
}

/** UTC milliseconds → the London date and time a `datetime-local` field shows. */
export function toLondonInput(ms: number): string {
  const p = partsAt(ms);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** The hour (0–23) on London's clock at a moment. */
export function londonHour(ms: number): number {
  return +partsAt(ms).hour!;
}

const londonClock12 = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true });

/** A London clock time as people say it: "5pm", "5:02pm". */
export function londonTime(ms: number): string {
  const p = Object.fromEntries(londonClock12.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.hour}${p.minute === '00' ? '' : `:${p.minute}`}${String(p.dayPeriod).toLowerCase().replace(/\W/g, '')}`;
}

/** "Good morning" before noon, "Good afternoon" until 5pm, then "Good evening" (London clock). */
export function greeting(ms: number): string {
  const h = londonHour(ms);
  return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

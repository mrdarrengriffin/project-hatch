/**
 * Opening hours (Settings, Opening hours): a week of openings, each saying where the truck will be (#70, D94). Times are
 * local HH:MM; an opening that closes earlier than it opens runs past midnight ("18:00" to "01:00").
 */

export interface HoursRange {
  opens: string;
  closes: string;
}

/** Weekday 1 = Monday, as stored. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export interface WeekOpening extends HoursRange {
  /** 1 = Monday. */
  weekday: number;
  locationId: string;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
/** When it closes, in minutes from the start of the day it opened: past 24 hours when it's after midnight. */
const closing = (r: HoursRange) => minutes(r.closes) + (r.closes <= r.opens ? 1440 : 0);
export const hoursOverlap = (a: HoursRange, b: HoursRange) => minutes(a.opens) < closing(b) && minutes(b.opens) < closing(a);

/**
 * The week as the page posts it: `o.<weekday>.<n>.opens`, `.closes` and `.place`. Fields for one place at a time needn't
 * say which. Two places open at once is allowed (the page warns); the same place twice at once is a mistake.
 */
export function weekFromForm(fields: Iterable<[string, unknown]>, places: readonly { id: string; name: string }[]): { week: WeekOpening[] } | { error: string } {
  const rows = new Map<string, Record<string, string>>();
  for (const [name, value] of fields) {
    const m = /^o\.([1-7])\.(\d{1,4})\.(opens|closes|place)$/.exec(name);
    if (!m || typeof value !== 'string') continue;
    const key = `${m[1]}.${m[2]}`;
    rows.set(key, { ...rows.get(key), [m[3]!]: value.trim(), day: m[1]! });
  }
  const week: WeekOpening[] = [];
  for (const r of rows.values()) {
    const day = WEEKDAYS[+r.day! - 1]!;
    const { opens = '', closes = '' } = r;
    if (!TIME.test(opens) || !TIME.test(closes)) return { error: `${day}: choose when you open and close.` };
    if (opens === closes) return { error: `${day}: opening and closing times are the same.` };
    const place = r.place === undefined && places.length === 1 ? places[0] : places.find((p) => p.id === r.place);
    if (!place) return { error: `${day}: choose where you’ll be.` };
    const next = { weekday: +r.day!, locationId: place.id, opens, closes };
    if (week.some((o) => o.weekday === next.weekday && o.locationId === next.locationId && hoursOverlap(o, next))) return { error: `${day}: two of your times${places.length > 1 ? ` at ${place.name}` : ''} overlap.` };
    week.push(next);
  }
  if (week.length > 100) return { error: 'That’s too many opening times.' };
  return { week: week.sort((a, b) => a.weekday - b.weekday || a.opens.localeCompare(b.opens)) };
}

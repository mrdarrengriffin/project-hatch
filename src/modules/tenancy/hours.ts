/**
 * A location's opening hours, typed as one line per weekday (Settings, Locations): "11:00-14:00, 17:00-21:00" for
 * split shifts, blank for closed. Times are local HH:MM; a range that ends earlier than it starts runs past
 * midnight ("18:00-01:00").
 */

export interface HoursRange {
  opens: string;
  closes: string;
}

/** Weekday 1 = Monday, as stored. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

const TIME = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;

function time(raw: string): string | null {
  const m = TIME.exec(raw.trim());
  return m ? `${m[1]!.padStart(2, '0')}:${m[2]}` : null;
}

/** One weekday's line: its ranges, or a message saying what's wrong. */
export function parseHours(line: string): { ranges: HoursRange[] } | { error: string } {
  const text = line.trim();
  if (!text || /^closed$/i.test(text)) return { ranges: [] };
  const ranges: HoursRange[] = [];
  for (const part of text.split(',')) {
    const [a, b, extra] = part.split(/[-–]/);
    const opens = a === undefined ? null : time(a);
    const closes = b === undefined ? null : time(b);
    if (!opens || !closes || extra !== undefined) return { error: `“${part.trim()}” isn’t a time range. Write it like 11:00-14:00.` };
    if (opens === closes) return { error: `${opens}-${closes} opens and closes at the same time.` };
    ranges.push({ opens, closes });
  }
  ranges.sort((x, y) => x.opens.localeCompare(y.opens));
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i]!.opens < ranges[i - 1]!.closes) return { error: `${ranges[i - 1]!.opens}-${ranges[i - 1]!.closes} and ${ranges[i]!.opens}-${ranges[i]!.closes} overlap.` };
  }
  return { ranges };
}

/** The line shown in the form for one weekday's ranges. */
export function formatHours(ranges: readonly HoursRange[]): string {
  return [...ranges].sort((x, y) => x.opens.localeCompare(y.opens)).map((r) => `${r.opens}-${r.closes}`).join(', ');
}

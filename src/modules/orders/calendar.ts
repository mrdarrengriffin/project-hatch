/** A collection reminder as a calendar event (#59, D89): the customer's own calendar does the reminding. Pure, so it can be tested. */

/** How long before collection the reminder can go off, in minutes. */
export const REMIND_BEFORE = [10, 20, 30, 45] as const;

export interface CalendarEvent {
  /** The same for one order however often it's added, so adding it again after a move changes the event. */
  uid: string;
  /** Goes up each time the order moves: calendars keep the highest. */
  version: number;
  start: number;
  end: number;
  title: string;
  place: string;
  notes: string;
  url: string;
  remindBefore: number;
  now: number;
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');

/** Lines are at most 75 bytes; a longer one carries on after a space (RFC 5545), never in the middle of a letter. */
function fold(line: string): string {
  const out: string[] = [];
  let part = '', bytes = 0;
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length;
    if (bytes + size > 74) out.push(part), (part = ''), (bytes = 0);
    part += ch;
    bytes += size;
  }
  return [...out, part].join('\r\n ');
}

/** The event as a calendar file (`.ics`). */
export function calendarFile(e: CalendarEvent): string {
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Collection reminder//EN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `SEQUENCE:${e.version}`,
      `DTSTAMP:${stamp(e.now)}`,
      `DTSTART:${stamp(e.start)}`,
      `DTEND:${stamp(e.end)}`,
      `SUMMARY:${escape(e.title)}`,
      ...(e.place ? [`LOCATION:${escape(e.place)}`] : []),
      `DESCRIPTION:${escape(`${e.notes}\n${e.url}`)}`,
      `URL:${e.url}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escape(e.title)}`,
      `TRIGGER:-PT${e.remindBefore}M`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}

/** The same event as a Google Calendar link, for a phone that won't open the file. Google decides when its alert goes off. */
export function googleCalendarLink(e: Pick<CalendarEvent, 'start' | 'end' | 'title' | 'place' | 'notes' | 'url'>): string {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${stamp(e.start)}/${stamp(e.end)}`, details: `${e.notes}\n${e.url}`, location: e.place });
  return `https://calendar.google.com/calendar/render?${q}`;
}

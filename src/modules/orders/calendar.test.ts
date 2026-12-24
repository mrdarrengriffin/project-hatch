import { describe, expect, it } from 'vitest';
import { translate } from '~/modules/kiosk/words';
import { calendarFile, googleCalendarLink, reminderText, type CalendarEvent } from './calendar';

const event: CalendarEvent = {
  uid: 'o1@demo', version: 2, start: Date.parse('2026-07-10T17:15:00Z'), end: Date.parse('2026-07-10T17:30:00Z'), title: 'Collect order 48, Demo; Burgers', place: 'Market Square, 1 High St',
  notes: 'Pay £8.50 at the window', url: 'https://demo.example/order/3c0e3f0e-0000-4000-8000-000000000001', remindBefore: 20, now: Date.parse('2026-07-10T12:00:00Z'),
};

describe('the calendar reminder (#59)', () => {
  it('writes an event in UTC with the alert asked for', () => {
    const file = calendarFile(event);
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
    for (const line of ['DTSTART:20260710T171500Z', 'DTEND:20260710T173000Z', 'SEQUENCE:2', 'TRIGGER:-PT20M', 'UID:o1@demo']) expect(file.split('\r\n')).toContain(line);
  });
  it('escapes names, so nobody can add lines of their own', () => {
    const file = calendarFile({ ...event, title: 'A, B; C\\D\r\nBEGIN:VALARM' });
    expect(file).toContain('SUMMARY:A\\, B\\; C\\\\D\\nBEGIN:VALARM\r\n');
    expect(file.match(/^BEGIN:VALARM/gm)).toHaveLength(1);
  });
  it('folds long lines at 75 bytes without splitting a letter', () => {
    const file = calendarFile({ ...event, place: 'Żółć £ '.repeat(30) });
    for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(file.replaceAll('\r\n ', '')).toContain('Żółć £ '.repeat(30));
  });
  it('makes a Google Calendar link', () => {
    const q = new URL(googleCalendarLink(event)).searchParams;
    expect(q.get('dates')).toBe('20260710T171500Z/20260710T173000Z');
    expect(q.get('text')).toBe(event.title);
  });
  it('says the same in the customer’s language, and nothing about paying once it’s paid', () => {
    const facts = { start: 1, end: 2, number: '48', brand: 'Demo Burgers', place: 'Market Square', pay: 'Pay £8.50 at the window' };
    const fr = reminderText(facts, (s) => translate('fr', s));
    expect(fr).toMatchObject({ title: 'Récupérer la commande 48 · Demo Burgers', notes: 'Payez £8.50 au comptoir' });
    expect(new URL(googleCalendarLink({ ...reminderText({ ...facts, pay: '' }, (s) => s), url: 'https://demo.example/order/1' })).searchParams.get('details')).toBe('https://demo.example/order/1');
  });
});

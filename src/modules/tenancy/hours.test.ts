import { describe, expect, it } from 'vitest';
import { formatHours, parseHours } from './hours';

describe('parseHours', () => {
  it('reads one range, split shifts and closed days', () => {
    expect(parseHours('11:00-14:00')).toEqual({ ranges: [{ opens: '11:00', closes: '14:00' }] });
    expect(parseHours('17:00-21:00, 11:00-14:00')).toEqual({
      ranges: [
        { opens: '11:00', closes: '14:00' },
        { opens: '17:00', closes: '21:00' },
      ],
    });
    expect(parseHours('')).toEqual({ ranges: [] });
    expect(parseHours('Closed')).toEqual({ ranges: [] });
  });

  it('accepts friendly forms: 9:00, dots and an en dash', () => {
    expect(parseHours('9.30 – 14:00')).toEqual({ ranges: [{ opens: '09:30', closes: '14:00' }] });
  });

  it('allows a range past midnight', () => {
    expect(parseHours('18:00-01:00')).toEqual({ ranges: [{ opens: '18:00', closes: '01:00' }] });
  });

  it.each([
    ['11-14', 'isn’t a time range'],
    ['11:00', 'isn’t a time range'],
    ['25:00-26:00', 'isn’t a time range'],
    ['11:00-14:00-16:00', 'isn’t a time range'],
    ['12:00-12:00', 'same time'],
    ['11:00-15:00, 14:00-18:00', 'overlap'],
  ])('refuses %s', (line, message) => {
    const r = parseHours(line);
    expect('error' in r && r.error).toContain(message);
  });
});

describe('formatHours', () => {
  it('writes ranges back in order, ready to parse again', () => {
    const ranges = [
      { opens: '17:00', closes: '21:00' },
      { opens: '11:00', closes: '14:00' },
    ];
    expect(formatHours(ranges)).toBe('11:00-14:00, 17:00-21:00');
    expect(parseHours(formatHours(ranges))).toEqual({ ranges: [...ranges].reverse() });
    expect(formatHours([])).toBe('');
  });
});

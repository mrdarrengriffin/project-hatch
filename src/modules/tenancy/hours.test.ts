import { describe, expect, it } from 'vitest';
import { hoursOverlap, weekFromForm } from './hours';

const ONE = [{ id: 'a', name: 'Market Square' }];
const TWO = [...ONE, { id: 'b', name: 'Riverside' }];
const row = (day: number, n: number, opens: string, closes: string, place?: string): [string, string][] => [
  [`o.${day}.${n}.opens`, opens],
  [`o.${day}.${n}.closes`, closes],
  ...(place === undefined ? [] : [[`o.${day}.${n}.place`, place] as [string, string]]),
];

describe('weekFromForm', () => {
  it('reads a week in order, two openings a day, each with its place', () => {
    expect(weekFromForm([...row(5, 1, '17:00', '22:00', 'b'), ...row(5, 0, '12:00', '14:30', 'a'), ...row(2, 0, '11:00', '14:00', 'a')], TWO)).toEqual({
      week: [
        { weekday: 2, locationId: 'a', opens: '11:00', closes: '14:00' },
        { weekday: 5, locationId: 'a', opens: '12:00', closes: '14:30' },
        { weekday: 5, locationId: 'b', opens: '17:00', closes: '22:00' },
      ],
    });
  });

  it('needn’t be told the place when there’s only one, and an empty week is fine', () => {
    expect(weekFromForm(row(1, 0, '11:00', '14:00'), ONE)).toEqual({ week: [{ weekday: 1, locationId: 'a', opens: '11:00', closes: '14:00' }] });
    expect(weekFromForm([['other', 'x']], ONE)).toEqual({ week: [] });
  });

  it('allows closing after midnight, and two places open at once', () => {
    expect(weekFromForm(row(6, 0, '18:00', '01:00'), ONE)).toHaveProperty('week');
    expect(weekFromForm([...row(6, 0, '11:00', '15:00', 'a'), ...row(6, 1, '14:00', '18:00', 'b')], TWO)).toHaveProperty('week');
  });

  it.each([
    ['a missing time', row(1, 0, '', '14:00'), 'choose when'],
    ['a time that isn’t one', row(1, 0, '25:00', '26:00'), 'choose when'],
    ['no length', row(1, 0, '12:00', '12:00'), 'the same'],
    ['a place that isn’t theirs', row(1, 0, '11:00', '14:00', 'zz'), 'where'],
    ['no place when there are two', row(1, 0, '11:00', '14:00'), 'where'],
    ['overlapping times at one place', [...row(1, 0, '11:00', '15:00', 'a'), ...row(1, 1, '14:00', '18:00', 'a')], 'at Market Square overlap'],
    ['overlapping past midnight', [...row(1, 0, '18:00', '01:00', 'a'), ...row(1, 1, '23:00', '23:30', 'a')], 'overlap'],
  ] as const)('refuses %s', (_, fields, message) => {
    const r = weekFromForm(fields as [string, string][], TWO);
    expect('error' in r && r.error).toContain(message);
  });

  it('openings that only touch don’t overlap', () => {
    expect(hoursOverlap({ opens: '11:00', closes: '14:00' }, { opens: '14:00', closes: '18:00' })).toBe(false);
  });
});

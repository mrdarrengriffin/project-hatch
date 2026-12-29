import { describe, expect, it } from 'vitest';
import { dayBar, dayWords, howLong, openingFor, pausesIn, perHalfHour, type PlannedOpening, type Shift } from './day-bar';

const at = (h: number, m = 0) => Date.UTC(2026, 11, 29, h, m);
const lunch: PlannedOpening = { from: at(11), to: at(14), locationId: 'a', place: 'Market Square' };
const evening: PlannedOpening = { from: at(17), to: at(21), locationId: 'b', place: 'Riverside' };
const shift = (over: Partial<Shift> = {}): Shift => ({ opened: at(11), closed: null, events: [], pausedUntil: null, ...over });

describe('dayBar', () => {
  it('draws the hours, when it was open and now, with room either side', () => {
    const bar = dayBar([evening, lunch], [shift({ opened: at(11, 10) })], at(12, 35))!;
    expect([bar.from, bar.to]).toEqual([at(10, 30), at(21, 30)]);
    expect(bar.hours).toEqual([{ from: at(11), to: at(14) }, { from: at(17), to: at(21) }]);
    expect(bar.open).toEqual([{ from: at(11, 10), to: at(12, 35) }]);
    expect(bar.marks).toEqual([at(11), at(14), at(17), at(21)]);
  });

  it('stretches to early and late trading, and to a day with no hours', () => {
    expect(dayBar([lunch], [shift({ opened: at(9, 40), closed: at(15, 5) })], at(16))).toMatchObject({ from: at(9), to: at(16, 30) });
    expect(dayBar([], [shift()], at(12))).toMatchObject({ hours: [], marks: [at(11)] });
    expect(dayBar([], [], at(12))).toBeNull();
    // Opened this very minute.
    expect(dayBar([], [shift({ opened: at(12) })], at(12))).not.toBeNull();
  });

  it('counts orders in each half hour', () => {
    const bar = dayBar([lunch], [], at(11))!;
    expect(perHalfHour(bar, [at(11, 5), at(11, 29), at(11, 30), at(23)])).toEqual([0, 2, 1, 0, 0, 0, 0, 0]);
  });
});

describe('pausesIn', () => {
  const paused = { kind: 'paused', at: at(12) };
  it('ends a pause when resumed, closed, or when it’s due', () => {
    expect(pausesIn(shift({ events: [paused, { kind: 'resumed', at: at(12, 10) }] }), at(13))).toEqual([{ from: at(12), to: at(12, 10) }]);
    expect(pausesIn(shift({ closed: at(12, 20), events: [paused, { kind: 'closed', at: at(12, 20) }] }), at(13))).toEqual([{ from: at(12), to: at(12, 20) }]);
    expect(pausesIn(shift({ events: [paused], pausedUntil: at(12, 15) }), at(12, 5))).toEqual([{ from: at(12), to: at(12, 15) }]);
    expect(pausesIn(shift({ events: [paused] }), at(12, 5))).toEqual([{ from: at(12), to: at(12, 5) }]);
  });
  it('pausing again while paused is one pause; moving place isn’t the end of it', () => {
    expect(pausesIn(shift({ events: [paused, { kind: 'moved', at: at(12, 2) }, { kind: 'paused', at: at(12, 5) }, { kind: 'resumed', at: at(12, 10) }] }), at(13))).toEqual([{ from: at(12), to: at(12, 10) }]);
  });
});

describe('dayWords', () => {
  const both = [lunch, evening];
  it('says what’s left, or how late it is, while open', () => {
    expect(dayWords(both, true, at(12, 35))).toBe('1 h 25 min left, until 2pm');
    expect(dayWords(both, true, at(14, 15))).toBe('15 min past your closing time, 2pm');
    expect(dayWords(both, true, at(10))).toBe('Your hours start at 11am');
  });
  it('says what’s next while closed, and where when there are several places', () => {
    expect(dayWords(both, false, at(15, 30))).toBe('Your hours start at 5pm at Riverside, in 1 h 30 min');
    expect(dayWords([evening], false, at(15, 30))).toBe('Your hours start at 5pm, in 1 h 30 min');
    expect(dayWords(both, false, at(11, 20))).toBe('Your hours started at 11am at Market Square');
    expect(dayWords(both, false, at(22))).toBe('No more hours today');
    expect(dayWords([], false, at(12))).toBe('No hours set for today');
  });
  it('knows where they should be, and writes lengths plainly', () => {
    expect([openingFor(both, at(12))?.place, openingFor(both, at(15))?.place, openingFor(both, at(22))]).toEqual(['Market Square', 'Riverside', null]);
    expect([howLong(20_000), howLong(3_600_000), howLong(5_100_000)]).toEqual(['1 min', '1 h', '1 h 25 min']);
  });
});

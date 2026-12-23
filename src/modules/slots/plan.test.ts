import { describe, expect, it } from 'vitest';
import { openingsOn, weekdayOf } from './openings';
import { biggestOrder, planOrder, planWalkUp, queueAt, slotStarts, timesFor, type FillWay, type SlotPart, type SlotState } from './plan';

/** Minutes after opening → a moment, so tests read as times on an evening that opens at 17:00. */
const OPEN = Date.UTC(2026, 11, 23, 17);
const at = (hhmm: string) => OPEN + ((+hhmm.slice(0, 2) - 17) * 60 + +hhmm.slice(3)) * 60_000;
const rules = (fill: FillWay = 'share', extra = {}) => ({ fill, lengthMinutes: 15, limit: 8, maxSlots: 2, ...extra });
const starts = slotStarts({ opens: OPEN, closes: at('21:00') }, 15);
const evening = (used: Record<string, number> = {}, extra: Partial<SlotState> = {}): SlotState => ({
  starts, used: new Map(Object.entries(used).map(([t, n]) => [at(t), n])), earliest: at('17:15'), ...extra,
});
const show = (parts: SlotPart[] | null) => parts && Object.fromEntries(parts.map((p) => [new Date(p.start).toISOString().slice(11, 16), p.portions]));

describe('slotStarts', () => {
  it('leaves a slot to cook after opening, and stops before closing', () => {
    expect(starts[0]).toBe(at('17:15'));
    expect(starts.at(-1)).toBe(at('20:45'));
    expect(slotStarts({ opens: OPEN, closes: at('17:15') }, 15)).toEqual([]);
  });
});

describe('sharing slots', () => {
  it('fills its own slot first, then the one before (the example in the spec)', () => {
    const s = evening({ '18:00': 2, '18:15': 5 });
    expect(show(planOrder(rules(), s, at('18:15'), 6))).toEqual({ '18:15': 3, '18:00': 3 });
    expect(planOrder(rules(), s, at('18:15'), 12)).toBeNull();
    expect(show(planOrder(rules(), s, at('18:15'), 3))).toEqual({ '18:15': 3 });
  });
  it('gives a small order a time a big one can’t have', () => {
    const s = evening({ '17:15': 8, '17:30': 5 });
    expect(timesFor(rules(), s, 2)[0]).toBe(at('17:30'));
    expect(timesFor(rules(), s, 12)[0]).toBe(at('18:00'));
  });
  it('never uses slots that are too soon, before opening, or across a break', () => {
    expect(planOrder(rules(), evening(), at('17:15'), 9)).toBeNull();
    expect(planOrder(rules(), evening({}, { earliest: at('18:00') }), at('18:00'), 9)).toBeNull();
    expect(planOrder(rules(), evening({}, { earliest: at('18:00') }), at('17:45'), 1)).toBeNull();
    const split = evening({}, { starts: starts.filter((t) => t !== at('18:00')) });
    expect(planOrder(rules(), split, at('18:15'), 9)).toBeNull();
  });
  it('respects slots staff closed or changed', () => {
    const s = evening({}, { limits: new Map([[at('18:00'), 0], [at('18:30'), 4]]) });
    expect(planOrder(rules(), s, at('18:00'), 1)).toBeNull();
    expect(planOrder(rules(), s, at('18:15'), 9)).toBeNull();
    expect(show(planOrder(rules(), s, at('18:30'), 6))).toEqual({ '18:30': 4, '18:15': 2 });
  });
  it('needs no space for drinks alone, but still a time that’s open', () => {
    expect(planOrder(rules(), evening({ '18:00': 8 }), at('18:00'), 0)).toEqual([]);
    expect(planOrder(rules(), evening(), at('17:00'), 0)).toBeNull();
  });
});

describe('the other ways to fill', () => {
  it('reserve: a big order has empty slots to itself, and holds all of them', () => {
    expect(show(planOrder(rules('reserve'), evening(), at('18:15'), 10))).toEqual({ '18:15': 8, '18:00': 8 });
    expect(planOrder(rules('reserve'), evening({ '18:00': 1 }), at('18:15'), 10)).toBeNull();
    expect(planOrder(rules('reserve'), evening({ '18:15': 5 }), at('18:15'), 6)).toBeNull();
    expect(planOrder(rules('reserve'), evening(), at('18:15'), 17)).toBeNull();
  });
  it('one: it fits its own slot or not at all', () => {
    expect(show(planOrder(rules('one'), evening({ '18:15': 5 }), at('18:15'), 3))).toEqual({ '18:15': 3 });
    expect(planOrder(rules('one'), evening({ '18:15': 5 }), at('18:15'), 4)).toBeNull();
  });
  it('orders: every order counts as one', () => {
    expect(show(planOrder(rules('orders'), evening({ '18:15': 7 }), at('18:15'), 30))).toEqual({ '18:15': 1 });
    expect(planOrder(rules('orders'), evening({ '18:15': 8 }), at('18:15'), 1)).toBeNull();
  });
  it('knows the biggest order, and an empty evening can take it', () => {
    expect((['share', 'reserve', 'one'] as const).map((f) => biggestOrder(rules(f)))).toEqual([16, 16, 8]);
    expect(biggestOrder(rules('orders'))).toBe(Infinity);
    for (const f of ['share', 'reserve', 'one'] as const) {
      expect(timesFor(rules(f), evening(), biggestOrder(rules(f))).length).toBeGreaterThan(0);
      expect(timesFor(rules(f), evening(), biggestOrder(rules(f)) + 1)).toEqual([]);
    }
  });
});

describe('kiosk orders', () => {
  it('take the first free space going forwards, around what’s booked', () => {
    expect(show(planWalkUp(rules(), evening({ '17:45': 5, '18:00': 8 }), at('17:30'), 4))).toEqual({ '17:45': 3, '18:15': 1 });
  });
  it('are never refused: a full evening goes over in the next slot', () => {
    const full = evening(Object.fromEntries(starts.map((t) => [new Date(t).toISOString().slice(11, 16), 8])));
    expect(show(planWalkUp(rules(), full, at('17:30'), 4))).toEqual({ '17:45': 4 });
    const nearly = evening(Object.fromEntries(starts.map((t) => [new Date(t).toISOString().slice(11, 16), t === at('17:45') ? 7 : 8])));
    expect(show(planWalkUp(rules(), nearly, at('17:30'), 4))).toEqual({ '17:45': 4 });
  });
  it('take nothing once the slots are over', () => {
    expect(planWalkUp(rules(), evening(), at('20:50'), 4)).toEqual([]);
  });
});

describe('queueAt', () => {
  it('is one slot before the first slot the food uses', () => {
    expect(queueAt(rules(), at('18:15'), [{ start: at('18:15'), portions: 8 }, { start: at('18:00'), portions: 2 }])).toBe(at('17:45'));
    expect(queueAt(rules(), at('18:15'), [])).toBe(at('18:00'));
  });
});

describe('openingsOn', () => {
  const week = new Map([[3, [{ opens: '11:00', closes: '14:00' }, { opens: '18:00', closes: '01:00' }]], [7, [{ opens: '00:30', closes: '04:00' }]]]);
  const iso = (date: string) => openingsOn(date, week).map((o) => [o.opens, o.closes].map((t) => new Date(t).toISOString().slice(0, 16)));
  it('gives split shifts, and hours past midnight, in UTC', () => {
    expect(weekdayOf('2026-12-23')).toBe(3);
    expect(iso('2026-12-23')).toEqual([['2026-12-23T11:00', '2026-12-23T14:00'], ['2026-12-23T18:00', '2026-12-24T01:00']]);
    expect(iso('2026-12-24')).toEqual([]);
  });
  it('follows summer time, and the night the clocks go back is an hour longer', () => {
    expect(iso('2026-07-01')[0]).toEqual(['2026-07-01T10:00', '2026-07-01T13:00']);
    expect(iso('2026-10-25')).toEqual([['2026-10-24T23:30', '2026-10-25T04:00']]);
  });
});

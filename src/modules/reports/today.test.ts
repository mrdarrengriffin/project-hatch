import { describe, expect, it } from 'vitest';
import { dayFigures, kitchenGotIt, percentChange, weekBefore } from './today';

// 19 Dec 2026 is winter: London time is UTC.
const at = (hhmm: string, day = '2026-12-19') => new Date(`${day}T${hhmm}:00Z`);

describe('dayFigures', () => {
  const orders = [
    { paymentState: 'paid', totalPence: 1000, at: at('12:10') },
    { paymentState: 'part_refunded', totalPence: 500, at: at('12:40') },
    { paymentState: 'awaiting_cash', totalPence: 700, at: at('18:05') },
    { paymentState: 'awaiting_payment', totalPence: 300, at: at('18:20') },
    { paymentState: 'voided', totalPence: 900, at: at('18:30') },
    { paymentState: 'paid', totalPence: 200, at: at('00:30', '2026-12-20') },
  ];

  it('sums takings and what is still to collect, leaving voided orders out', () => {
    const f = dayFigures(orders);
    expect(f).toMatchObject({ count: 5, takingsPence: 1700, cashDuePence: 700, windowDuePence: 300, cardDuePence: 0 });
    expect(f.byHour[12]).toBe(2);
    expect(f.byHour[18]).toBe(2);
    expect(f.byHour[0]).toBe(1);
  });

  it('counts only orders up to a time of day, with after midnight as late in the day', () => {
    expect(dayFigures(orders, at('13:00')).count).toBe(2);
    expect(dayFigures(orders, at('23:00')).count).toBe(4);
    expect(dayFigures(orders, at('01:00', '2026-12-20')).count).toBe(5);
  });
});

describe('kitchenGotIt', () => {
  it('counts a booked order from when it joins the queue, and any other from when it was placed (#58)', () => {
    const placedAt = at('10:00'), createdAt = at('09:58');
    expect(kitchenGotIt({ queueAt: null, placedAt, createdAt })).toEqual(placedAt);
    expect(kitchenGotIt({ queueAt: at('17:45'), placedAt, createdAt })).toEqual(at('17:45'));
    // Booked for the soonest time, whose start had already come.
    expect(kitchenGotIt({ queueAt: at('09:45'), placedAt, createdAt })).toEqual(placedAt);
    expect(kitchenGotIt({ queueAt: null, placedAt: null, createdAt })).toEqual(createdAt);
  });
});

describe('weekBefore', () => {
  it('goes back seven days, across months and years', () => {
    expect(weekBefore('2026-12-19')).toBe('2026-12-12');
    expect(weekBefore('2027-01-03')).toBe('2026-12-27');
  });
});

describe('percentChange', () => {
  it('rounds and signs the change, or says nothing without a figure to compare', () => {
    expect(percentChange(112, 100)).toBe('+12%');
    expect(percentChange(92, 100)).toBe('−8%');
    expect(percentChange(100, 100)).toBe('0%');
    expect(percentChange(50, 0)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { billedDates, invoiceNumber, isOverdue, monthDates, monthFigures, previousMonth } from './rules';

describe('monthFigures', () => {
  const terms = { feeBp: 250, minimumPence: null, vatBp: 0 };
  it('is a share of takings, rounded to the penny', () => {
    expect(monthFigures(1_234_567, terms, false)).toEqual({ takingsPence: 1_234_567, feePence: 30_864, topUpPence: 0, vatPence: 0, totalPence: 30_864 });
  });
  it('tops up to the minimum in a full month only', () => {
    const min = { ...terms, minimumPence: 5_000 };
    expect(monthFigures(100_000, min, false)).toMatchObject({ feePence: 2_500, topUpPence: 2_500, totalPence: 5_000 });
    expect(monthFigures(100_000, min, true)).toMatchObject({ feePence: 2_500, topUpPence: 0, totalPence: 2_500 });
    expect(monthFigures(1_000_000, min, false)).toMatchObject({ feePence: 25_000, topUpPence: 0 });
  });
  it('adds VAT on the fee and any top-up', () => {
    expect(monthFigures(100_000, { feeBp: 250, minimumPence: 5_000, vatBp: 2_000 }, false)).toMatchObject({ vatPence: 1_000, totalPence: 6_000 });
  });
  it('never charges on negative takings (more refunded than taken)', () => {
    expect(monthFigures(-500, terms, false)).toMatchObject({ takingsPence: 0, feePence: 0, totalPence: 0 });
  });
});

describe('months', () => {
  it('knows month lengths and the month before', () => {
    expect(monthDates('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29' });
    expect(previousMonth('2027-01-01')).toBe('2026-12');
    expect(previousMonth('2026-12-19')).toBe('2026-11');
  });
  it('bills from the start date, a part month when it starts mid-month', () => {
    expect(billedDates('2026-12', '2026-01-01')).toEqual({ from: '2026-12-01', to: '2026-12-31', partMonth: false });
    expect(billedDates('2026-12', '2026-12-10')).toEqual({ from: '2026-12-10', to: '2026-12-31', partMonth: true });
    expect(billedDates('2026-12', '2027-01-01')).toBeNull();
  });
});

describe('invoices', () => {
  it('numbers and overdue', () => {
    expect(invoiceNumber(42)).toBe('HATCH-000042');
    expect(isOverdue('due', 1000, 1001)).toBe(true);
    expect(isOverdue('paid', 1000, 2000)).toBe(false);
    expect(isOverdue('due', 1000, 1000)).toBe(false);
  });
});

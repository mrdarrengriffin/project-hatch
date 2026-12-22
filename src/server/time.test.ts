import { describe, expect, it } from 'vitest';
import { businessDate, greeting, londonTime } from './time';

describe('londonTime', () => {
  it('says the time as people do, on the London clock', () => {
    expect(londonTime(Date.UTC(2026, 11, 19, 17, 2))).toBe('5:02pm');
    expect(londonTime(Date.UTC(2026, 11, 19, 9, 0))).toBe('9am');
    // Summer: London is an hour ahead.
    expect(londonTime(Date.UTC(2026, 6, 1, 11, 30))).toBe('12:30pm');
  });
});

describe('greeting', () => {
  it('follows the London clock', () => {
    expect(greeting(Date.UTC(2026, 11, 19, 9))).toBe('Good morning');
    expect(greeting(Date.UTC(2026, 11, 19, 14))).toBe('Good afternoon');
    expect(greeting(Date.UTC(2026, 11, 19, 19))).toBe('Good evening');
    expect(greeting(Date.UTC(2026, 11, 19, 1))).toBe('Good evening');
  });
});

describe('businessDate', () => {
  it('is the London date, or the day before when it’s earlier than the business day’s start', () => {
    expect(businessDate(new Date(Date.UTC(2027, 0, 1, 0, 30)))).toBe('2027-01-01');
    expect(businessDate(new Date(Date.UTC(2027, 0, 1, 0, 30)), '04:00')).toBe('2026-12-31');
    expect(businessDate(new Date(Date.UTC(2027, 0, 1, 4, 0)), '04:00')).toBe('2027-01-01');
    // Summer: 03:30 London is 02:30 UTC, still the night before; 1 March back to 28 February.
    expect(businessDate(new Date(Date.UTC(2026, 6, 2, 2, 30)), '04:00')).toBe('2026-07-01');
    expect(businessDate(new Date(Date.UTC(2027, 2, 1, 1, 0)), '04:00')).toBe('2027-02-28');
  });
});

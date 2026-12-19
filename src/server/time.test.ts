import { describe, expect, it } from 'vitest';
import { greeting, londonTime } from './time';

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

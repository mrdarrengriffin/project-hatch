import { describe, expect, it } from 'vitest';
import { elapsed, waited } from './ticket';

const placed = 1_000_000_000_000;
const after = (s: number) => placed + s * 1000;

describe('ticket timer', () => {
  it('shows minutes and seconds under an hour', () => {
    expect(elapsed(placed, after(0))).toBe('00:00');
    expect(elapsed(placed, after(7 * 60 + 42))).toBe('07:42');
    expect(elapsed(placed, after(59 * 60 + 59))).toBe('59:59');
  });
  it('switches to hours and minutes, then days and hours', () => {
    expect(elapsed(placed, after(3600))).toBe('1h 00m');
    expect(elapsed(placed, after(3600 + 7 * 60 + 42))).toBe('1h 07m');
    expect(elapsed(placed, after(23 * 3600 + 59 * 60))).toBe('23h 59m');
    expect(elapsed(placed, after(2 * 86400 + 3 * 3600))).toBe('2d 03h');
  });
  it('never goes negative and handles no time', () => {
    expect(elapsed(placed, placed - 5000)).toBe('00:00');
    expect(elapsed(null, placed)).toBe('--:--');
  });
  it('says the wait in words', () => {
    expect(waited(placed, after(0))).toBe('Waiting under a second');
    expect(waited(placed, after(1))).toBe('Waiting 1 second');
    expect(waited(placed, after(7 * 60 + 42))).toBe('Waiting 7 minutes 42 seconds');
    expect(waited(placed, after(3600 + 60 + 30))).toBe('Waiting 1 hour 1 minute');
    expect(waited(placed, after(86400 + 2 * 3600))).toBe('Waiting 1 day 2 hours');
  });
});

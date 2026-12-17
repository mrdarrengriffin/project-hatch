import { describe, expect, it } from 'vitest';
import { isNight, londonTime } from './theme';

describe('isNight', () => {
  it('follows a fixed choice', () => {
    expect(isNight('day', '18:00', '06:00', '23:00')).toBe(false);
    expect(isNight('night', '18:00', '06:00', '12:00')).toBe(true);
  });

  it('switches at the times on auto, across midnight', () => {
    expect(isNight('auto', '18:00', '06:00', '17:59')).toBe(false);
    expect(isNight('auto', '18:00', '06:00', '18:00')).toBe(true);
    expect(isNight('auto', '18:00', '06:00', '02:30')).toBe(true);
    expect(isNight('auto', '18:00', '06:00', '06:00')).toBe(false);
  });

  it('handles a night that starts after midnight, and equal times', () => {
    expect(isNight('auto', '01:00', '05:00', '03:00')).toBe(true);
    expect(isNight('auto', '01:00', '05:00', '23:00')).toBe(false);
    expect(isNight('auto', '18:00', '18:00', '20:00')).toBe(false);
  });
});

describe('londonTime', () => {
  it('reads UK time, summer and winter', () => {
    expect(londonTime(new Date('2026-07-01T17:30:00Z'))).toBe('18:30');
    expect(londonTime(new Date('2026-12-01T17:30:00Z'))).toBe('17:30');
  });
});

import { describe, expect, it } from 'vitest';
import { estimateMinutes, fitWait, madeStatusIds, samplesFrom, waitText } from './wait';

const min = 60_000;

describe('waiting time', () => {
  it('adds a little for every order waiting', () => {
    expect(estimateMinutes({ baseMinutes: 4, perOrderMinutes: 1 }, 0)).toBe(4);
    expect(estimateMinutes({ baseMinutes: 4, perOrderMinutes: 1.5 }, 6)).toBe(13);
  });

  it('shows a 5-minute band', () => {
    expect(waitText(3)).toBe('Under 5 minutes');
    expect(waitText(5)).toBe('About 5–10 minutes');
    expect(waitText(13)).toBe('About 10–15 minutes');
    expect(waitText(75)).toBe('Over an hour');
  });

  it('counts the orders waiting when each was placed', () => {
    const s = samplesFrom([
      { placedAt: 0, readyAt: 5 * min },
      { placedAt: 1 * min, readyAt: 7 * min },
      { placedAt: 2 * min, readyAt: 9 * min },
      { placedAt: 10 * min, readyAt: 14 * min },
      { placedAt: 20 * min, readyAt: 200 * min }, // forgotten on the screen
    ]);
    expect(s).toEqual([
      { waiting: 0, minutes: 5 },
      { waiting: 1, minutes: 6 },
      { waiting: 2, minutes: 7 },
      { waiting: 0, minutes: 4 },
    ]);
  });

  it('learns the two numbers from past orders', () => {
    const samples = Array.from({ length: 120 }, (_, i) => ({ waiting: i % 10, minutes: 3 + 1.2 * (i % 10) + ((i % 3) - 1) * 0.5 }));
    expect(fitWait(samples)).toEqual({ baseMinutes: 3, perOrderMinutes: 1 });
    expect(fitWait(samples.slice(0, 10))).toBeNull();
  });

  it('never learns that a longer queue means a shorter wait', () => {
    const samples = Array.from({ length: 60 }, (_, i) => ({ waiting: i % 5, minutes: 10 - (i % 5) }));
    expect(fitWait(samples)).toEqual({ baseMinutes: 8, perOrderMinutes: 0 });
  });

  it('treats the ready status and anything after it as made', () => {
    const ids = madeStatusIds([
      { id: 'new', sort: 1, closed: false },
      { id: 'cooking', sort: 2, closed: false },
      { id: 'ready', sort: 3, closed: false },
      { id: 'collected', sort: 4, closed: true },
    ]);
    expect([...ids].sort()).toEqual(['collected', 'ready']);
  });
});

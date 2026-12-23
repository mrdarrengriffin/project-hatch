import { describe, expect, it } from 'vitest';
import { openWithoutHours, placeNow } from './day';
import { slotStarts } from './plan';

const H = 3_600_000, open = (a: number, b: number) => ({ opens: a * H, closes: b * H });
const market = { locationId: 'market', openings: [open(12, 15), open(17, 21)] };
const park = { locationId: 'park', openings: [open(11, 14)] };
const evening = { locationId: 'evening', openings: [open(17, 20)] };

describe('where today’s times are', () => {
  it('is where staff opened, whatever the hours say', () => {
    expect(placeNow([market, park], 13 * H, 'park', null)?.locationId).toBe('park');
    expect(placeNow([market], 13 * H, 'somewhere', null)).toEqual({ locationId: 'somewhere', openings: [] });
  });
  it('is where it opens next, once the first place has closed', () => {
    expect(placeNow([park, evening], 10 * H, null, null)?.locationId).toBe('park');
    expect(placeNow([park, evening], 15 * H, null, null)?.locationId).toBe('evening');
    expect(placeNow([park], 15 * H, null, null)).toBeNull();
  });
  it('doesn’t guess between two places open at the same time, unless it was last at one', () => {
    expect(placeNow([market, park], 10 * H, null, null)).toBeNull();
    expect(placeNow([market, park], 10 * H, null, 'market')?.locationId).toBe('market');
  });
  it('offers times on the clock when staff open without any hours', () => {
    const now = 18 * H + 7 * 60_000, starts = slotStarts(openWithoutHours(now, 15), 15);
    expect(starts[0]).toBe(18 * H);
    expect(starts.at(-1)).toBeLessThan(now + 3 * H);
    expect(starts.every((s) => s % (15 * 60_000) === 0)).toBe(true);
  });
});

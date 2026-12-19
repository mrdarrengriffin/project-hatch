import { describe, expect, it } from 'vitest';
import { activeFeatures } from './rules';

describe('activeFeatures', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  it('keeps grants with no end date', () => {
    expect([...activeFeatures([{ feature: 'stock', until: null }], now)]).toEqual(['stock']);
  });
  it('drops a grant once its end date has passed', () => {
    expect(activeFeatures([{ feature: 'ai', until: new Date('2026-12-19T11:59:59Z') }], now).size).toBe(0);
    expect(activeFeatures([{ feature: 'ai', until: new Date('2026-12-20T00:00:00Z') }], now).has('ai')).toBe(true);
  });
  it('ignores features Hatch no longer has', () => {
    expect(activeFeatures([{ feature: 'gone', until: null }], now).size).toBe(0);
  });
});

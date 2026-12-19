import { describe, expect, it } from 'vitest';
import { cleanStartingFeatures, grantsFromForm, startingFeaturesFromForm, untilInput } from './inputs';

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};
const now = new Date('2026-12-19T12:00:00Z');

describe('features form', () => {
  it('gives ticked features, with no end date when the date is blank', () => {
    expect(grantsFromForm(form({ 'feature:stock': 'on', 'until:stock': '', 'until:ai': '2027-01-31' }), now)).toEqual({
      grants: [{ feature: 'stock', until: null }],
    });
  });

  it('lasts to the end of the chosen day in London, in winter and summer', () => {
    const winter = grantsFromForm(form({ 'feature:ai': 'on', 'until:ai': '2027-01-31' }), now);
    expect(winter).toEqual({ grants: [{ feature: 'ai', until: new Date('2027-02-01T00:00:00Z') }] });
    const summer = grantsFromForm(form({ 'feature:ai': 'on', 'until:ai': '2027-07-31' }), now);
    expect(summer).toEqual({ grants: [{ feature: 'ai', until: new Date('2027-07-31T23:00:00Z') }] });
    expect(untilInput(new Date('2027-07-31T23:00:00Z'))).toBe('2027-07-31');
    expect(untilInput(null)).toBe('');
  });

  it('refuses a date that has passed or is not a date', () => {
    expect(grantsFromForm(form({ 'feature:ai': 'on', 'until:ai': '2026-12-18' }), now)).toEqual({ problem: 'AI: that date has passed.' });
    expect(grantsFromForm(form({ 'feature:ai': 'on', 'until:ai': 'soon' }), now)).toEqual({ problem: "AI: that isn't a date." });
  });

  it('reads and cleans the features new businesses start with', () => {
    expect(startingFeaturesFromForm(form({ 'feature:stock': 'on' }))).toEqual(['stock']);
    expect(cleanStartingFeatures(['ai', 'gone', 'stock'])).toEqual(['stock', 'ai']);
    expect(cleanStartingFeatures('nope')).toEqual([]);
  });
});

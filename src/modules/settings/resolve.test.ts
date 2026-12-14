import { describe, expect, it } from 'vitest';
import { kdsSettings, orderingSettings, SETTINGS_GROUPS } from './groups';
import { cleanOverrides, resolveSettings } from './resolve';

describe('resolveSettings', () => {
  it('gives every group complete defaults with no overrides', () => {
    for (const group of SETTINGS_GROUPS) expect(() => resolveSettings(group, [])).not.toThrow();
    expect(resolveSettings(kdsSettings, []).sounds).toBe(true);
  });

  it('lets the more specific scope win, field by field', () => {
    const account = { busyStatus: 'quiet', pauseMinutes: 5 };
    const brand = { pauseMinutes: 15 };
    const location = { busyStatus: 'busy' };
    const s = resolveSettings(orderingSettings, [account, brand, location]);
    expect(s.busyStatus).toBe('busy');
    expect(s.pauseMinutes).toBe(15);
    expect(s.pauseMessage).toMatch(/catch up/);
  });

  it('ignores stored fields that no longer fit the schema', () => {
    const s = resolveSettings(orderingSettings, [{ pauseMinutes: 'ten', retired: true }]);
    expect(s.pauseMinutes).toBe(10);
    expect(s).not.toHaveProperty('retired');
  });
});

describe('cleanOverrides', () => {
  it('keeps only set, valid fields', () => {
    expect(cleanOverrides(kdsSettings, { sounds: false, showPrices: undefined })).toEqual({ sounds: false });
  });

  it('rejects unknown fields and bad values', () => {
    expect(() => cleanOverrides(kdsSettings, { volume: 3 })).toThrow();
    expect(() => cleanOverrides(kdsSettings, { hideClosedAfterSeconds: -1 })).toThrow();
  });
});

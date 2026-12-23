import { describe, expect, it } from 'vitest';
import { slotSettings } from '~/modules/settings/groups';
import { resolveSettings } from '~/modules/settings/resolve';
import { explainSlots } from './explain';
import type { SlotSettings } from './settings';

const set = (over: Partial<SlotSettings> = {}) => ({ ...resolveSettings(slotSettings, []), enabled: true, ...over }) as SlotSettings;
const dishes = [{ name: 'Classic Burger', portions: 1 }, { name: 'Family Platter', portions: 4 }, { name: 'Cola', portions: 0 }];

describe('“What this means” in Settings', () => {
  it('puts the usual settings in plain words, with the business’s own dishes', () => {
    const { lines, warnings } = explainSlots(set(), 16, dishes);
    expect(lines).toEqual([
      'You’ll take up to *8 dishes every 15 minutes*, about 32 an hour.',
      'An order counts as *big* when it doesn’t fit in its slot. One over 8 portions always is.',
      'The most food in one order is *16 portions*.',
      'At 17:40 on a quiet evening, someone ordering 1 dish could collect at *18:00 – 18:15*, and 9 dishes at *18:15 – 18:30*.',
      '1 Family Platter, 1 Classic Burger and 1 Cola is *5 portions*.',
      'An order for 20:00 can be cancelled until *19:45*, or sooner if you start it early or it’s a big one.',
    ]);
    expect(warnings).toEqual([]);
  });
  it('drops portions when orders are counted, and shows one time when asked', () => {
    const { lines } = explainSlots(set({ fill: 'orders', showAs: 'time' }), 20, dishes);
    expect(lines.join(' ')).not.toMatch(/portion/);
    expect(lines[0]).toContain('*8 orders every 15 minutes*');
    expect(lines[2]).toContain('collect at *18:00*.');
  });
  it('says what’s big when slots are reserved: only more than a whole slot', () => {
    expect(explainSlots(set({ fill: 'reserve' }), 16, dishes).lines[1]).toBe('An order counts as *big* when it’s over 8 portions.');
  });
  it('warns when settings clash', () => {
    expect(explainSlots(set(), 20, dishes).warnings[0]).toContain('20 items in one order, but only 16 portions fit');
    expect(explainSlots(set(), 16, dishes.map((d) => ({ ...d, portions: 1 }))).warnings[0]).toContain('drinks too');
    expect(explainSlots(set({ fill: 'one', limit: 3 }), 3, dishes).warnings[0]).toContain('Family Platter is 4 portions');
  });
  it('makes sense for every combination of choices', () => {
    for (const fill of ['share', 'reserve', 'one', 'orders'] as const)
      for (const lengthMinutes of ['5', '10', '15', '20', '30', '60'] as const)
        for (const notice of ['slot', '60'] as const)
          for (const cancelUntil of ['start', '120', 'never'] as const) {
            const { lines, warnings } = explainSlots(set({ fill, lengthMinutes, notice, cancelUntil, limit: 1 }), 1, []);
            expect(lines.join(' ') + warnings.join(' ')).not.toMatch(/undefined|NaN|Infinity|no times/);
          }
  });
});

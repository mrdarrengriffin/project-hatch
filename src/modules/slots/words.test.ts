import { describe, expect, it } from 'vitest';
import { translate } from '~/modules/kiosk/words';
import { slotNotice } from './words';

const Q = 900_000, at = (h: number, m = 0) => Date.UTC(2027, 0, 5, h, m);
const rules = { fill: 'share' as const, lengthMinutes: 15, limit: 8, maxSlots: 2 };
const settings = { showAs: 'window', showLow: true } as never;
const offer = (starts: number[], used: [number, number][] = [], earliest = 0, opensAt: number | null = null, s = settings) => ({ settings: s, rules, state: { starts, used: new Map(used), earliest }, opensAt });
const evening = Array.from({ length: 8 }, (_, i) => at(18) + i * Q);

describe('what the top of the menu says', () => {
  it('is only a line on a normal night', () => {
    expect(slotNotice(offer(evening), true, at(17, 30))).toEqual({ status: 'Open', tone: 'open', earliest: '18:00 – 18:15', banner: null });
  });
  it('says when it opens, before anyone has', () => {
    expect(slotNotice(offer(evening, [], 0, at(17, 45)), false, at(12)).status).toBe('Opens at 17:45');
  });
  it('says how many times are left when they’re low, unless the owner turned that off', () => {
    const used = evening.slice(0, 5).map((s): [number, number] => [s, 8]);
    expect(slotNotice(offer(evening, used), true, at(17, 30)).banner).toMatchObject({ kind: 'low', title: 'Only 3 collection times left this evening', text: 'The earliest is 19:15 – 19:30.' });
    expect(slotNotice(offer(evening, used, 0, null, { showAs: 'time', showLow: false } as never), true, at(17, 30))).toMatchObject({ earliest: '19:15', banner: null });
  });
  it('tells fully booked, finished and closed apart', () => {
    const full = evening.map((s): [number, number] => [s, 8]);
    expect(slotNotice(offer(evening, full), true, at(17, 30)).banner).toMatchObject({ title: 'Fully booked for this evening', text: 'You can still order at the hatch.' });
    expect(slotNotice(offer(evening, [], at(23)), true, at(22)).banner?.title).toBe('No collection times left today');
    expect(slotNotice(offer([]), false, at(12)).status).toBe('Closed');
  });
  it('is in every language', () => {
    for (const lang of ['pl', 'es', 'fr'] as const)
      for (const en of ['Earliest collection 18:00 – 18:15', 'Only 3 collection times left this evening', 'Only 5 collection times left today', 'The earliest is 19:15.', 'Collect today, 18:00', 'Place order for 18:00', 'Fully booked for today']) expect(translate(lang, en), `${lang}: ${en}`).not.toBe(en);
    expect(translate('fr', 'Collect today, 18:00')).toBe('Retrait aujourd’hui, 18:00');
    expect(translate('pl', 'Only 5 collection times left today')).toContain('zostało tylko 5 terminów');
  });
});

import { describe, expect, it } from 'vitest';
import { SlotPicker, type PhoneSlots } from './slot-picker';

const Q = 900_000, T = Date.UTC(2027, 0, 5, 18), starts = [0, 1, 2, 3, 4, 5].map((i) => T + i * Q);
const data = (used: [number, number][] = [], more: Partial<PhoneSlots> = {}): PhoneSlots => ({
  rules: { fill: 'share', lengthMinutes: 15, limit: 8, maxSlots: 2 }, showAs: 'window', showLow: true, starts, used, limits: [], earliest: T, noticeMs: 0, now: T - Q, place: 'Market Square', portions: { cola: 0 }, ...more,
});
const make = (d = data(), lines = [{ itemId: 'burger', quantity: 3 }]) => ({ p: new SlotPicker(d, () => lines), lines });

describe('picking a collection time', () => {
  it('starts on the soonest, and follows it until they choose', () => {
    const { p } = make();
    expect([p.start, p.isSoonest]).toEqual([starts[0], true]);
    p.update(data([[starts[0]!, 8]]));
    expect(p.start).toBe(starts[1]);
  });
  it('never moves a time they chose: says it’s gone and offers the nearest', () => {
    const { p } = make();
    p.choose(starts[3]!);
    // The one before is full too, but can still be had: part of it is cooked in the slot before that.
    p.update(data([[starts[3]!, 8], [starts[2]!, 8]]));
    expect(p.start).toBeNull();
    expect(p.lost).toEqual({ start: starts[3], taken: false, near: [starts[1], starts[2], starts[4]] });
    p.choose(starts[4]!);
    expect([p.start, p.lost]).toEqual([starts[4], null]);
  });
  it('offers the nearest when the server says someone just took it', () => {
    const { p } = make();
    p.taken(starts[0]!);
    expect(p.lost?.taken).toBe(true);
    expect(p.start).toBeNull();
  });
  it('counts portions, so drinks fit anywhere and a huge order fits nowhere', () => {
    const { p, lines } = make(data([[starts[0]!, 8]]));
    lines[0] = { itemId: 'cola', quantity: 9 };
    expect(p.start).toBe(starts[0]);
    lines[0] = { itemId: 'burger', quantity: 17 };
    expect([p.tooBig, p.start]).toEqual([true, null]);
  });
  it('says why a time can’t be had', () => {
    const { p } = make(data([[starts[1]!, 8], [starts[2]!, 8], [starts[3]!, 3]]), [{ itemId: 'burger', quantity: 10 }]);
    expect(p.hours.flatMap((h) => h.times.map((t) => t.note))).toEqual(['Too soon', 'Full', 'Full', 'Full', '', '']);
    expect(p.hours.map((h) => h.hour)).toEqual(['6pm', '7pm']);
  });
});

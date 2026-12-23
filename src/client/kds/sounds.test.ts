import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AFTER_MS, soundsFor } from './sounds';

describe('kitchen display sounds', () => {
  it('rings once for new orders, however many', () => {
    expect(soundsFor(3, [])).toEqual([{ sound: 'order', after: 0 }]);
    expect(soundsFor(0, [])).toEqual([]);
  });

  it('plays trouble over a fix, and after the bell', () => {
    expect(soundsFor(0, [{ level: 'ok' }])).toEqual([{ sound: 'fixed', after: 0 }]);
    expect(soundsFor(0, [{ level: 'ok' }, { level: 'warn' }])).toEqual([{ sound: 'alert', after: 0 }]);
    expect(soundsFor(1, [{ level: 'bad' }])).toEqual([{ sound: 'order', after: 0 }, { sound: 'alert', after: AFTER_MS }]);
  });

  it('has every recording', () => {
    const names = [...readFileSync('src/client/kds/sounds.ts', 'utf8').matchAll(/'((?:new-order|alert|fixed)-\d)'/g)].map((m) => m[1]);
    expect(names).toHaveLength(5);
    for (const n of names) expect(existsSync(`public/sounds/kds/${n}.wav`), n).toBe(true);
  });
});

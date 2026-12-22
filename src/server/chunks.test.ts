import { describe, expect, it } from 'vitest';
import { chunk, inChunks, insertParts, MAX_VALUES } from './chunks';

describe('chunks', () => {
  it('splits a list into parts under the limit, keeping every item in order', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => i);
    expect(chunk(ids).map((p) => p.length)).toEqual([90, 90, 70]);
    expect(await inChunks(ids, async (part) => part)).toEqual(ids);
    expect(chunk([])).toEqual([]);
  });
  it('sizes insert parts by the values each row sends', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ a: i, b: i, c: i, d: i, e: i, f: i, g: i }));
    const parts = insertParts(rows);
    expect(parts.flat()).toEqual(rows);
    for (const p of parts) expect(p.length * (7 + 3)).toBeLessThanOrEqual(MAX_VALUES);
  });
});

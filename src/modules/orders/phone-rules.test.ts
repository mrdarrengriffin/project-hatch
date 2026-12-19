import { describe, expect, it } from 'vitest';
import { readOrderIds, rememberOrder } from './phone-rules';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('the phone’s remembered orders', () => {
  it('keeps the newest five, without repeats', () => {
    let cookie: string | undefined;
    for (const n of [1, 2, 3, 2, 4, 5, 6]) cookie = JSON.stringify(rememberOrder(cookie, id(n)));
    expect(JSON.parse(cookie!)).toEqual([id(6), id(5), id(4), id(2), id(3)]);
  });

  it('ignores anything that isn’t a list of order ids', () => {
    expect(readOrderIds(undefined)).toEqual([]);
    expect(readOrderIds('not json')).toEqual([]);
    expect(readOrderIds('{"a":1}')).toEqual([]);
    expect(readOrderIds(JSON.stringify(['x', id(1), 3]))).toEqual([id(1)]);
  });
});

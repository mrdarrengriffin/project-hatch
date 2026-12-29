import { describe, expect, it } from 'vitest';
import { phoneNumber, phoneOrdersMaxAge, readOrderIds, rememberOrder, tooBigForPhone } from './phone-rules';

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

describe('an order for a later day (#58)', () => {
  it('takes a phone number however it’s typed, and nothing else', () => {
    expect(['07700 900 123', '+44 (7700) 900-123', '0770', 'call me', ''].map(phoneNumber)).toEqual(['07700900123', '+447700900123', null, null, null]);
  });
  it('is remembered until the day after it’s collected', () => {
    expect(phoneOrdersMaxAge(null)).toBe(16 * 3600);
    expect(phoneOrdersMaxAge(3 * 86_400_000, 0)).toBe(4 * 86_400);
  });
});

describe('the biggest phone order (#47)', () => {
  const limits = { maxItems: 20, maxOrderPence: 15_000 };
  it('allows an order up to both limits, and names them when it goes over either', () => {
    expect(tooBigForPhone(20, 15_000, limits)).toBeNull();
    expect(tooBigForPhone(21, 1_000, limits)).toContain('up to 20 items or £150.00');
    expect(tooBigForPhone(3, 15_001, limits)).not.toBeNull();
  });
});

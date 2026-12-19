import { describe, expect, it } from 'vitest';
import { endsToday, priceNow, saleOn, saleWords, saving } from './sale';

describe('priceNow', () => {
  const v = { pricePence: 850, salePricePence: 700 };
  it('uses the sale price while the sale is on', () => {
    expect(priceNow(v, null, 1000)).toEqual({ pricePence: 700, wasPence: 850 });
    expect(priceNow(v, 2000, 1000)).toEqual({ pricePence: 700, wasPence: 850 });
  });
  it('goes back to the usual price once it ends', () => {
    expect(saleOn(1000, 1000)).toBe(false);
    expect(priceNow(v, 1000, 1000)).toEqual({ pricePence: 850, wasPence: null });
  });
  it('ignores a missing or not-lower sale price', () => {
    expect(priceNow({ pricePence: 850, salePricePence: null }, null, 0)).toEqual({ pricePence: 850, wasPence: null });
    expect(priceNow({ pricePence: 850, salePricePence: 900 }, null, 0)).toEqual({ pricePence: 850, wasPence: null });
  });
});

describe('saving', () => {
  it('is the biggest saving, "up to" when sizes differ', () => {
    expect(saving([{ pricePence: 700, wasPence: 850 }, { pricePence: 950, wasPence: 1100 }])).toEqual({ pence: 150, upTo: false });
    expect(saving([{ pricePence: 700, wasPence: 850 }, { pricePence: 900, wasPence: 1100 }])).toEqual({ pence: 200, upTo: true });
    expect(saving([{ pricePence: 700, wasPence: 850 }, { pricePence: 1100, wasPence: null }])).toEqual({ pence: 150, upTo: true });
    expect(saving([{ pricePence: 700, wasPence: null }])).toBeNull();
  });
});

describe('endsToday and saleWords', () => {
  // 19 Dec 2026, 11:00 in London (GMT).
  const now = Date.UTC(2026, 11, 19, 11, 0);
  const money = (p: number) => `£${(p / 100).toFixed(2)}`;
  it('names the time only when the sale ends later today', () => {
    expect(endsToday(Date.UTC(2026, 11, 19, 15, 0), now)).toBe('3pm');
    expect(endsToday(Date.UTC(2026, 11, 19, 15, 30), now)).toBe('3:30pm');
    expect(endsToday(Date.UTC(2026, 11, 20, 15, 0), now)).toBeNull();
    expect(endsToday(null, now)).toBeNull();
  });
  it('says the saving and the end', () => {
    expect(saleWords([{ pricePence: 700, wasPence: 850 }], Date.UTC(2026, 11, 19, 15, 0), now, money)).toEqual({ save: 'Save £1.50', ends: 'ends 3pm' });
    expect(saleWords([{ pricePence: 700, wasPence: 850 }, { pricePence: 900, wasPence: 1100 }], null, now, money)).toEqual({ save: 'Save up to £2.00', ends: null });
    expect(saleWords([{ pricePence: 700, wasPence: null }], null, now, money)).toBeNull();
  });
});

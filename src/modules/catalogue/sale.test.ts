import { describe, expect, it } from 'vitest';
import { endsToday, priceNow, SALE_GRACE_MS, salePriceFor, saleOn, saleWords, saving } from './sale';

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

describe('the grace at checkout', () => {
  it('honours a sale that ended while the customer ordered, not one long gone', () => {
    const v = { pricePence: 850, salePricePence: 700 };
    const end = Date.UTC(2026, 11, 19, 15, 0);
    // Checkout prices as of now minus the grace (loadBrandMenu's saleGraceMs).
    expect(priceNow(v, end, end + 10 * 60_000 - SALE_GRACE_MS).pricePence).toBe(700);
    expect(priceNow(v, end, end + 31 * 60_000 - SALE_GRACE_MS).pricePence).toBe(850);
  });
});

describe('salePriceFor (#37)', () => {
  it('takes a percentage off, to the nearest penny', () => {
    expect(salePriceFor(900, { kind: 'percent', percent: 20 })).toBe(720);
    expect(salePriceFor(355, { kind: 'percent', percent: 15 })).toBe(302);
  });
  it('takes an amount off, or sets a new price', () => {
    expect(salePriceFor(900, { kind: 'off', pence: 150 })).toBe(750);
    expect(salePriceFor(900, { kind: 'price', pence: 699 })).toBe(699);
  });
  it('refuses anything that isn’t cheaper but still costs something', () => {
    expect(salePriceFor(900, { kind: 'off', pence: 900 })).toBeNull();
    expect(salePriceFor(900, { kind: 'price', pence: 950 })).toBeNull();
    expect(salePriceFor(900, { kind: 'percent', percent: 0 })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { formatPence, priceBasket, PricingError } from '../src/server/pricing/price-basket';
import type { CatalogProduct } from '../src/server/pricing/types';

const burger: CatalogProduct = {
  id: 'p1',
  name: 'Burger',
  pricePence: 850,
  soldOut: false,
  extras: [
    { id: 'e1', name: 'Cheese', pricePence: 100 },
    { id: 'e2', name: 'Bacon', pricePence: 150 },
  ],
};
const fries: CatalogProduct = { id: 'p2', name: 'Fries', pricePence: 300, soldOut: true, extras: [] };
const catalog = new Map([burger, fries].map((p) => [p.id, p]));

describe('priceBasket', () => {
  it('prices lines with extras and quantity in integer pence', () => {
    const basket = priceBasket([{ productId: 'p1', quantity: 2, extraIds: ['e1', 'e2'] }], catalog);
    expect(basket.lines[0]!.lineTotalPence).toBe((850 + 100 + 150) * 2);
    expect(basket.totalPence).toBe(2200);
  });

  it('ignores duplicate extra ids', () => {
    const basket = priceBasket([{ productId: 'p1', quantity: 1, extraIds: ['e1', 'e1'] }], catalog);
    expect(basket.totalPence).toBe(950);
  });

  it.each([
    [[], 'empty'],
    [[{ productId: 'nope', quantity: 1, extraIds: [] }], 'unknown_product'],
    [[{ productId: 'p2', quantity: 1, extraIds: [] }], 'sold_out'],
    [[{ productId: 'p1', quantity: 1, extraIds: ['e9'] }], 'unknown_extra'],
    [[{ productId: 'p1', quantity: 0, extraIds: [] }], 'bad_quantity'],
    [[{ productId: 'p1', quantity: 1.5, extraIds: [] }], 'bad_quantity'],
  ])('rejects %j with %s', (input, code) => {
    expect(() => priceBasket(input, catalog)).toThrowError(PricingError);
    try {
      priceBasket(input, catalog);
    } catch (e) {
      expect((e as PricingError).code).toBe(code);
    }
  });
});

describe('formatPence', () => {
  it('formats as pounds', () => {
    expect(formatPence(1050)).toBe('£10.50');
    expect(formatPence(5)).toBe('£0.05');
  });
});

import { describe, expect, it } from 'vitest';
import { formatPence, priceBasket, PricingError, type PricingErrorCode } from '~/modules/catalogue/pricing/price-basket';
import type { BasketLineInput, CatalogProduct } from '~/modules/catalogue/pricing/types';

const pizza: CatalogProduct = {
  id: 'p1',
  name: 'Pizza',
  pricePence: 900,
  soldOut: false,
  groups: [
    {
      id: 'g_crust',
      name: 'Choose your crust',
      minSelect: 1,
      maxSelect: 1,
      options: [
        { id: 'thin', name: 'Thin', pricePence: 0, soldOut: false, isDefault: true },
        { id: 'stuffed', name: 'Stuffed', pricePence: 200, soldOut: true, isDefault: false },
        { id: 'deep', name: 'Deep pan', pricePence: 150, soldOut: false, isDefault: false },
      ],
    },
    {
      id: 'g_top',
      name: 'Extra toppings',
      minSelect: 0,
      maxSelect: 2,
      options: [
        { id: 'olives', name: 'Olives', pricePence: 75, soldOut: false, isDefault: false },
        { id: 'chilli', name: 'Chilli', pricePence: 50, soldOut: false, isDefault: false },
        { id: 'basil', name: 'Basil', pricePence: 0, soldOut: false, isDefault: false },
      ],
    },
  ],
};
const fries: CatalogProduct = { id: 'p2', name: 'Fries', pricePence: 300, soldOut: true, groups: [] };
const cola: CatalogProduct = { id: 'p3', name: 'Cola', pricePence: 150, soldOut: false, groups: [] };
const catalog = new Map([pizza, fries, cola].map((p) => [p.id, p]));

const line = (productId: string, optionIds: string[] = [], quantity = 1): BasketLineInput => ({
  productId,
  quantity,
  optionIds,
});

describe('priceBasket', () => {
  it('prices options and quantity in integer pence', () => {
    const basket = priceBasket([line('p1', ['deep', 'olives', 'chilli'], 2), line('p3')], catalog);
    expect(basket.lines[0]!.lineTotalPence).toBe((900 + 150 + 75 + 50) * 2);
    expect(basket.totalPence).toBe(2350 + 150);
  });

  it('snapshots options with their group, in group order', () => {
    const basket = priceBasket([line('p1', ['chilli', 'thin'])], catalog);
    expect(basket.lines[0]!.options.map((o) => [o.groupName, o.name])).toEqual([
      ['Choose your crust', 'Thin'],
      ['Extra toppings', 'Chilli'],
    ]);
  });

  it('ignores duplicate option ids', () => {
    expect(priceBasket([line('p1', ['thin', 'olives', 'olives'])], catalog).totalPence).toBe(975);
  });

  it.each<[BasketLineInput[], PricingErrorCode]>([
    [[], 'empty'],
    [[line('nope')], 'unknown_product'],
    [[line('p2')], 'sold_out'],
    [[line('p3', [], 0)], 'bad_quantity'],
    [[line('p3', [], 1.5)], 'bad_quantity'],
    [[line('p1', [])], 'too_few_options'],
    [[line('p1', ['thin', 'deep'])], 'too_many_options'],
    [[line('p1', ['thin', 'olives', 'chilli', 'basil'])], 'too_many_options'],
    [[line('p1', ['stuffed'])], 'option_sold_out'],
    [[line('p1', ['thin', 'x'])], 'unknown_option'],
    [[line('p3', ['thin'])], 'unknown_option'],
  ])('rejects %j with %s', (input, code) => {
    let error: unknown;
    try {
      priceBasket(input, catalog);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(PricingError);
    expect((error as PricingError).code).toBe(code);
  });
});

describe('formatPence', () => {
  it('formats as pounds', () => {
    expect(formatPence(1050)).toBe('£10.50');
    expect(formatPence(5)).toBe('£0.05');
  });
});

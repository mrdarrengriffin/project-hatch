import { describe, expect, it } from 'vitest';
import {
  combinedAllergens,
  formatPence,
  includedTax,
  priceBasket,
  PricingError,
  type PricingErrorCode,
} from './price-basket';
import type { BasketLineInput, Catalog, CatalogItem } from './types';

const pizza: CatalogItem = {
  id: 'pizza',
  name: 'Pizza',
  categoryName: 'Pizza',
  allergens: ['gluten', 'milk'],
  variations: [
    { id: 'pizza10', name: '10 inch', pricePence: 900, costPence: 250, taxRateBp: 2000, soldOut: false },
    { id: 'pizza12', name: '12 inch', pricePence: 1100, costPence: null, taxRateBp: 2000, soldOut: true },
  ],
  lists: [
    {
      id: 'crust',
      name: 'Choose your crust',
      minSelect: 1,
      maxSelect: 1,
      modifiers: [
        { id: 'thin', name: 'Thin', pricePence: 0, costPence: 0, allergens: [], isDefault: true, soldOut: false },
        { id: 'stuffed', name: 'Stuffed', pricePence: 200, costPence: 50, allergens: ['milk'], isDefault: false, soldOut: true },
        { id: 'deep', name: 'Deep pan', pricePence: 150, costPence: 40, allergens: [], isDefault: false, soldOut: false },
      ],
    },
    {
      id: 'top',
      name: 'Extra toppings',
      minSelect: 0,
      maxSelect: 2,
      modifiers: [
        { id: 'olives', name: 'Olives', pricePence: 75, costPence: 15, allergens: [], isDefault: false, soldOut: false },
        { id: 'anchovy', name: 'Anchovies', pricePence: 100, costPence: null, allergens: ['fish'], isDefault: false, soldOut: false },
        { id: 'basil', name: 'Basil', pricePence: 0, costPence: 0, allergens: [], isDefault: false, soldOut: false },
      ],
    },
  ],
};
const cola: CatalogItem = {
  id: 'cola',
  name: 'Cola',
  categoryName: 'Drinks',
  allergens: [],
  variations: [{ id: 'cola1', name: '', pricePence: 150, costPence: 40, taxRateBp: 2000, soldOut: false }],
  lists: [],
};
const catalog: Catalog = new Map(
  [pizza, cola].flatMap((item) => item.variations.map((variation) => [variation.id, { item, variation }] as const)),
);

const line = (variationId: string, modifierIds: string[] = [], quantity = 1): BasketLineInput => ({
  variationId,
  quantity,
  modifierIds,
});
const vat = { vatRegistered: true };

function expectCode(fn: () => unknown, code: PricingErrorCode) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PricingError);
    expect((e as PricingError).code).toBe(code);
    return;
  }
  throw new Error(`expected PricingError ${code}`);
}

describe('priceBasket', () => {
  it('prices the variation, modifiers and quantity in integer pence', () => {
    const b = priceBasket([line('pizza10', ['deep', 'olives'], 2), line('cola1')], catalog, vat);
    expect(b.lines[0]).toMatchObject({ unitPence: 900, modifiersPence: 225, linePence: 2250, variationName: '10 inch' });
    expect(b.subtotalPence).toBe(2400);
    expect(b.totalPence).toBe(2400);
  });

  it('snapshots modifiers with their list, in list order', () => {
    const b = priceBasket([line('pizza10', ['olives', 'thin'])], catalog, vat);
    expect(b.lines[0]!.modifiers.map((m) => [m.listName, m.name])).toEqual([
      ['Choose your crust', 'Thin'],
      ['Extra toppings', 'Olives'],
    ]);
  });

  it('works out VAT inside the price, only for VAT-registered brands', () => {
    const b = priceBasket([line('cola1', [], 3)], catalog, vat);
    expect(b.taxPence).toBe(75); // £4.50 incl. 20% VAT
    expect(b.lines[0]!.taxRateBp).toBe(2000);
    const unregistered = priceBasket([line('cola1', [], 3)], catalog, { vatRegistered: false });
    expect(unregistered.taxPence).toBe(0);
    expect(unregistered.lines[0]!.taxRateBp).toBe(0);
  });

  it('adds up cost, counting unknown costs as nothing', () => {
    const b = priceBasket([line('pizza10', ['deep', 'anchovy'], 2)], catalog, vat);
    expect(b.lines[0]!.costPence).toBe((250 + 40 + 0) * 2);
    expect(b.costPence).toBe(580);
  });

  it("combines the item's allergens with the chosen modifiers'", () => {
    const b = priceBasket([line('pizza10', ['thin', 'anchovy'])], catalog, vat);
    expect(b.lines[0]!.allergens).toEqual(['gluten', 'fish', 'milk']);
  });

  it('enforces list rules and availability', () => {
    expectCode(() => priceBasket([], catalog, vat), 'empty');
    expectCode(() => priceBasket([line('nope')], catalog, vat), 'unknown_item');
    expectCode(() => priceBasket([line('pizza12', ['thin'])], catalog, vat), 'sold_out');
    expectCode(() => priceBasket([line('pizza10')], catalog, vat), 'too_few_modifiers');
    expectCode(() => priceBasket([line('pizza10', ['thin', 'deep'])], catalog, vat), 'too_many_modifiers');
    expectCode(() => priceBasket([line('pizza10', ['stuffed'])], catalog, vat), 'modifier_sold_out');
    expectCode(() => priceBasket([line('pizza10', ['thin', 'ghost'])], catalog, vat), 'unknown_modifier');
    expectCode(() => priceBasket([line('cola1', [], 0)], catalog, vat), 'bad_quantity');
    expectCode(() => priceBasket([line('cola1', [], 51)], catalog, vat), 'bad_quantity');
  });

  it('ignores duplicate modifier ids', () => {
    const b = priceBasket([line('pizza10', ['thin', 'olives', 'olives'])], catalog, vat);
    expect(b.lines[0]!.modifiers).toHaveLength(2);
  });
});

describe('helpers', () => {
  it('rounds included VAT to the penny', () => {
    expect(includedTax(1000, 2000)).toBe(167);
    expect(includedTax(1000, 0)).toBe(0);
  });

  it('orders combined allergens by the legal list, without repeats', () => {
    expect(combinedAllergens(['milk', 'gluten'], [['milk'], ['celery']])).toEqual(['celery', 'gluten', 'milk']);
  });

  it('formats pence as pounds', () => {
    expect(formatPence(1234)).toBe('£12.34');
    expect(formatPence(-50)).toBe('-£0.50');
  });
});

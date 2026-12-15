import { describe, expect, it } from 'vitest';
import { priceBasket, PricingError } from '~/modules/catalogue/pricing/price-basket';
import type { Catalog, CatalogItem } from '~/modules/catalogue/pricing/types';
import {
  crossedLowStock,
  lineUsage,
  modifierInStock,
  recipeCost,
  sumUsage,
  toStockUses,
  unitUsage,
  variationInStock,
  type StockLevels,
} from './stock';

const single = [
  { ingredientId: 'patty', qty: 1 },
  { ingredientId: 'bun', qty: 1 },
];
const double = [
  { ingredientId: 'patty', qty: 2 },
  { ingredientId: 'bun', qty: 1 },
];
const cheese = [{ ingredientId: 'cheese', qty: 1 }];
const noBun = [{ ingredientId: 'bun', qty: -1 }];
const levels = (patty: number, bun = 100): StockLevels =>
  new Map([
    ['patty', { name: 'Beef patties', unit: 'each' as const, quantity: patty }],
    ['bun', { name: 'Buns', unit: 'each' as const, quantity: bun }],
  ]);

describe('usage', () => {
  it('is variation + modifiers, times quantity', () => {
    expect(lineUsage(single, [cheese], 3)).toEqual(new Map([['patty', 3], ['bun', 3], ['cheese', 3]]));
  });

  it('subtracts removals, never below zero', () => {
    expect(unitUsage(single, [noBun, noBun])).toEqual(new Map([['patty', 1]]));
  });

  it('sums lines', () => {
    expect(sumUsage([unitUsage(single), unitUsage(double)]).get('patty')).toBe(3);
  });
});

describe('availability', () => {
  it('needs the recipe for a variation, and recipe + modifier for a modifier', () => {
    expect(variationInStock(double, levels(1))).toBe(false);
    expect(variationInStock(single, levels(1))).toBe(true);
    expect(modifierInStock(single, [{ ingredientId: 'patty', qty: 1 }], levels(1))).toBe(false);
  });

  it('treats no recipe, or untracked ingredients, as unlimited; negative stock as none', () => {
    expect(variationInStock([], levels(0))).toBe(true);
    expect(variationInStock(cheese, levels(0))).toBe(true);
    expect(variationInStock(single, levels(-2))).toBe(false);
  });
});

describe('low stock', () => {
  const after = (quantity: number, lowStockAt: number | null) => [{ ingredientId: 'patty', quantity, lowStockAt }];
  it('fires when a change crosses the level, and only then', () => {
    expect(crossedLowStock(after(9, 10), new Map([['patty', 2]]))).toEqual(['patty']);
    expect(crossedLowStock(after(12, 10), new Map([['patty', 2]]))).toEqual([]);
    expect(crossedLowStock(after(8, 10), new Map([['patty', 1]]))).toEqual([]);
    expect(crossedLowStock(after(1, null), new Map([['patty', 5]]))).toEqual([]);
  });
});

describe('recipe cost', () => {
  const costs = new Map([
    ['patty', { unit: 'each' as const, unitCostPence: 110 }],
    ['bun', { unit: 'each' as const, unitCostPence: 35 }],
    ['sauce', { unit: 'g' as const, unitCostPence: 800 }],
    ['secret', { unit: 'each' as const, unitCostPence: null }],
  ]);
  it('adds ingredients, per kg for grams, rounded', () => {
    expect(recipeCost([...double, { ingredientId: 'sauce', qty: 30 }], costs)).toBe(220 + 35 + 24);
  });
  it('is unknown when any ingredient cost is, or there is no recipe', () => {
    expect(recipeCost([...single, { ingredientId: 'secret', qty: 1 }], costs)).toBeNull();
    expect(recipeCost([], costs)).toBeNull();
  });
  it('ignores removals', () => {
    expect(recipeCost(noBun, costs)).toBe(0);
  });
});

describe('priceBasket with stock', () => {
  const burger: CatalogItem = {
    id: 'burger',
    name: 'Burger',
    categoryName: 'Burgers',
    allergens: [],
    variations: [
      { id: 'single', name: 'Single', pricePence: 850, costPence: null, taxRateBp: 0, soldOut: false, recipe: single },
      { id: 'double', name: 'Double', pricePence: 1100, costPence: null, taxRateBp: 0, soldOut: false, recipe: double },
    ],
    lists: [],
  };
  const catalog: Catalog = new Map(burger.variations.map((variation) => [variation.id, { item: burger, variation }]));
  const opts = (patty: number) => ({ vatRegistered: false, stock: levels(patty) });

  it("follows the owner's example: 50 patties, 10 singles leave 40, 5 doubles leave 30", () => {
    const ten = priceBasket([{ variationId: 'single', quantity: 10, modifierIds: [] }], catalog, opts(50));
    expect(ten.stockUsed.find((u) => u.ingredientId === 'patty')!.qty).toBe(10);
    const five = priceBasket([{ variationId: 'double', quantity: 5, modifierIds: [] }], catalog, opts(40));
    expect(five.stockUsed.find((u) => u.ingredientId === 'patty')!.qty).toBe(10);
  });

  it('rejects a basket whose lines together need more than the truck has', () => {
    const lines = [
      { variationId: 'double', quantity: 1, modifierIds: [] },
      { variationId: 'single', quantity: 1, modifierIds: [] },
    ];
    expect(() => priceBasket(lines, catalog, opts(2))).toThrow(PricingError);
    expect(priceBasket(lines, catalog, opts(3)).stockUsed[0]).toMatchObject({ ingredientId: 'patty', qty: 3 });
  });

  it('snapshots only tracked ingredients, by name', () => {
    const used = toStockUses(new Map([['patty', 2], ['untracked', 5]]), levels(10));
    expect(used).toEqual([{ ingredientId: 'patty', name: 'Beef patties', unit: 'each', qty: 2 }]);
  });
});

import { describe, expect, it } from 'vitest';
import { priceBasket, PricingError } from '~/modules/catalogue/pricing/price-basket';
import type { CatalogProduct } from '~/modules/catalogue/pricing/types';
import {
  crossedLowStock,
  fits,
  lineUsage,
  optionInStock,
  productInStock,
  sumUsage,
  toStockUses,
  unitUsage,
  type StockLevels,
} from '~/modules/inventory/stock';

const burger = [
  { stockItemId: 'patty', qty: 1 },
  { stockItemId: 'bun', qty: 1 },
  { stockItemId: 'cheese', qty: 1 },
];
const double = [{ stockItemId: 'patty', qty: 1 }];
const noCheese = [{ stockItemId: 'cheese', qty: -1 }];
const noBun = [{ stockItemId: 'bun', qty: -1 }];

const levels = (patty: number, bun = 100, cheese = 100): StockLevels =>
  new Map([
    ['patty', { name: 'Patties', unit: 'each' as const, quantity: patty }],
    ['bun', { name: 'Buns', unit: 'each' as const, quantity: bun }],
    ['cheese', { name: 'Cheese slices', unit: 'each' as const, quantity: cheese }],
  ]);

describe('usage', () => {
  it('is base + options, times quantity', () => {
    expect(lineUsage(burger, [double], 5)).toEqual(new Map([['patty', 10], ['bun', 5], ['cheese', 5]]));
  });

  it('subtracts removals, never below zero', () => {
    expect(unitUsage(burger, [noCheese])).toEqual(new Map([['patty', 1], ['bun', 1]]));
    expect(unitUsage(burger, [noCheese, noCheese]).has('cheese')).toBe(false);
  });

  it('sums lines', () => {
    expect(sumUsage([lineUsage(burger, [], 2), lineUsage(burger, [double, noBun], 1)])).toEqual(
      new Map([['patty', 4], ['bun', 2], ['cheese', 3]]),
    );
  });

  it("follows the user's example: 50 patties, 10 burgers → 40, 5 doubles → 30", () => {
    let patties = 50;
    patties -= lineUsage(burger, [], 10).get('patty')!;
    expect(patties).toBe(40);
    patties -= lineUsage(burger, [double], 5).get('patty')!;
    expect(patties).toBe(30);
  });
});

describe('availability', () => {
  it('needs the base recipe for the product', () => {
    expect(productInStock(burger, levels(1))).toBe(true);
    expect(productInStock(burger, levels(0))).toBe(false);
    expect(productInStock(burger, levels(5, 0))).toBe(false);
  });

  it('needs base + option for an option', () => {
    expect(optionInStock(burger, double, levels(2))).toBe(true);
    expect(optionInStock(burger, double, levels(1))).toBe(false);
    // A removal makes the product possible even without that item.
    expect(optionInStock(burger, noBun, levels(5, 0))).toBe(true);
  });

  it('treats items without a recipe, or untracked items, as unlimited', () => {
    expect(productInStock([], levels(0))).toBe(true);
    expect(fits(new Map([['unknown', 999]]), levels(0))).toBe(true);
  });

  it('counts negative stock as none', () => {
    expect(productInStock(burger, levels(-3))).toBe(false);
  });
});

describe('low stock', () => {
  const items = (quantity: number, lowStockAt: number | null = 10) => [{ id: 'patty', quantity, lowStockAt }];
  it('fires when a sale crosses the level', () => {
    expect(crossedLowStock(items(9), new Map([['patty', 2]]))).toEqual(['patty']); // 11 → 9
    expect(crossedLowStock(items(10), new Map([['patty', 1]]))).toEqual(['patty']); // 11 → 10
  });
  it('stays quiet above it, once below it, or with no level', () => {
    expect(crossedLowStock(items(11), new Map([['patty', 1]]))).toEqual([]);
    expect(crossedLowStock(items(8), new Map([['patty', 1]]))).toEqual([]); // 9 → 8: already warned
    expect(crossedLowStock(items(0, null), new Map([['patty', 5]]))).toEqual([]);
    expect(crossedLowStock(items(5), new Map())).toEqual([]);
  });
});

describe('priceBasket with stock', () => {
  const option = (id: string, recipe: { stockItemId: string; qty: number }[] = []) => ({
    id, name: id, pricePence: id === 'double' ? 250 : 0, soldOut: false, isDefault: false, recipe,
  });
  const catalog = new Map<string, CatalogProduct>([
    [
      'classic',
      {
        id: 'classic', name: 'Classic Burger', pricePence: 850, soldOut: false, recipe: burger,
        groups: [
          { id: 'size', name: 'Size', minSelect: 0, maxSelect: 1, options: [option('double', double)] },
          { id: 'remove', name: 'Remove', minSelect: 0, maxSelect: 2, options: [option('nocheese', noCheese)] },
        ],
      },
    ],
    ['fries', { id: 'fries', name: 'Fries', pricePence: 350, soldOut: false, groups: [] }],
  ]);

  it('snapshots the stock used, by name', () => {
    const basket = priceBasket(
      [
        { productId: 'classic', quantity: 2, optionIds: ['double'] },
        { productId: 'classic', quantity: 1, optionIds: ['nocheese'] },
        { productId: 'fries', quantity: 3, optionIds: [] },
      ],
      catalog,
      levels(50),
    );
    expect(basket.stockUsed).toEqual([
      { stockItemId: 'bun', name: 'Buns', unit: 'each', qty: 3 },
      { stockItemId: 'cheese', name: 'Cheese slices', unit: 'each', qty: 2 },
      { stockItemId: 'patty', name: 'Patties', unit: 'each', qty: 5 },
    ]);
  });

  it('rejects a basket whose lines together need more than is left', () => {
    // 3 patties left: each line alone fits, together they need 4.
    const lines = [
      { productId: 'classic', quantity: 2, optionIds: [] },
      { productId: 'classic', quantity: 1, optionIds: ['double'] },
    ];
    expect(() => priceBasket(lines, catalog, levels(3))).toThrow(PricingError);
    try {
      priceBasket(lines, catalog, levels(3));
    } catch (e) {
      expect((e as PricingError).code).toBe('out_of_stock');
      expect((e as PricingError).message).toMatch(/patties/);
    }
    expect(() => priceBasket(lines, catalog, levels(4))).not.toThrow();
  });

  it('ignores stock when nothing is tracked', () => {
    expect(priceBasket([{ productId: 'classic', quantity: 50, optionIds: [] }], catalog).stockUsed).toEqual([]);
  });
});

describe('toStockUses', () => {
  it('drops untracked items', () => {
    expect(toStockUses(new Map([['patty', 2], ['gone', 1]]), levels(9))).toEqual([
      { stockItemId: 'patty', name: 'Patties', unit: 'each', qty: 2 },
    ]);
  });
});

import { countsInput, recipeLineInput, stockItemInput } from '~/modules/inventory/inputs';

describe('stock validation', () => {
  it('needs a count for every item, whole and not negative', () => {
    expect(countsInput.safeParse({ ids: ['a', 'b'], quantities: [40, 0] }).success).toBe(true);
    expect(countsInput.safeParse({ ids: ['a', 'b'], quantities: [40] }).success).toBe(false);
    expect(countsInput.safeParse({ ids: ['a'], quantities: [-1] }).success).toBe(false);
    expect(countsInput.safeParse({ ids: ['a'], quantities: [1.5] }).success).toBe(false);
  });
  it('lets options give stock back but not products', () => {
    const line = { ownerId: 'x', stockItemId: 's', qty: -1 };
    expect(recipeLineInput.safeParse({ ...line, kind: 'option' }).success).toBe(true);
    expect(recipeLineInput.safeParse({ ...line, kind: 'product' }).success).toBe(false);
    expect(recipeLineInput.safeParse({ ...line, kind: 'option', qty: 0 }).success).toBe(false);
  });
  it('accepts a stock item with or without a warning level', () => {
    expect(stockItemInput.parse({ name: ' Patties ', unit: 'each', lowStockAt: null }).name).toBe('Patties');
    expect(stockItemInput.safeParse({ name: 'Flour', unit: 'kg', lowStockAt: 5 }).success).toBe(false);
  });
});

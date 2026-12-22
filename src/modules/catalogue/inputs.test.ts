import { describe, expect, it } from 'vitest';
import {
  defaultsProblem,
  itemInput,
  listWarnings,
  modifierInput,
  modifierListInput,
  moveItem,
  overrideInput,
  parsePricePence,
  penceToInput,
  soldOutInput,
  variationInput,
} from './inputs';

describe('parsePricePence', () => {
  it.each([
    ['4.50', 450],
    ['£4.50', 450],
    [' 4.5 ', 450],
    ['4', 400],
    ['0', 0],
    ['0.05', 5],
    ['£ 12.99', 1299],
    ['10000', 1_000_000],
  ])('%s → %i', (input, pence) => expect(parsePricePence(input)).toBe(pence));

  it.each(['', '-1', '4.505', '4,50', 'abc', '1e3', '10000.01', '.50', '4.'])('rejects %j', (input) =>
    expect(parsePricePence(input)).toBeNull(),
  );

  it('round-trips through the input format', () => {
    for (const p of [0, 5, 450, 1299, 1_000_000]) expect(parsePricePence(penceToInput(p))).toBe(p);
  });
});

describe('item and size inputs', () => {
  const item = { categoryId: 'c1', name: ' Classic Burger ', description: null, badge: null, quickAdd: true, allergensChecked: false, image: null, removeImage: false };

  it('takes the first size price only when creating, and trims text', () => {
    const parsed = itemInput.parse({ ...item, price: '8.50', allergens: ['gluten'] });
    expect(parsed).toMatchObject({ name: 'Classic Burger', description: '', price: 850, allergens: ['gluten'] });
    expect(itemInput.parse({ ...item, id: 'i1', price: '' }).price).toBeNull();
  });

  it('rejects unknown allergens and bad prices', () => {
    expect(itemInput.safeParse({ ...item, allergens: ['peanut-butter'] }).success).toBe(false);
    expect(itemInput.safeParse({ ...item, price: '8,50' }).success).toBe(false);
  });

  it('treats a blank cost as unknown', () => {
    const v = variationInput.parse({ itemId: 'i1', name: 'Large', price: '11.00', cost: '', taxRateId: null, sku: null });
    expect(v).toMatchObject({ price: 1100, cost: null });
    expect(variationInput.parse({ itemId: 'i1', name: null, price: '9', cost: '3.20', sku: null }).cost).toBe(320);
  });
});

describe('modifier inputs', () => {
  it('keeps min at or below max', () => {
    const list = { name: 'Sauce', description: null, display: 'chips' as const };
    expect(modifierListInput.safeParse({ ...list, minSelect: 1, maxSelect: 1 }).success).toBe(true);
    expect(modifierListInput.safeParse({ ...list, minSelect: 2, maxSelect: 1 }).success).toBe(false);
  });

  it('carries allergens a modifier adds', () => {
    const m = modifierInput.parse({ listId: 'l1', name: 'Cheese', shortDescription: null, price: '1', cost: null, allergens: ['milk'], isDefault: false, image: null, removeImage: false });
    expect(m.allergens).toEqual(['milk']);
  });

  it('accepts a per-item override that only hides', () => {
    expect(overrideInput.parse({ itemId: 'i1', modifierId: 'm1', price: '', isDefault: 'inherit', hidden: true })).toMatchObject({ price: null, hidden: true });
  });

  it('only accepts known sold-out targets', () => {
    expect(soldOutInput.safeParse({ brandId: 'b', target: 'variation', targetId: 'v', soldOut: true }).success).toBe(true);
    expect(soldOutInput.safeParse({ brandId: 'b', target: 'category', targetId: 'c', soldOut: true }).success).toBe(false);
  });
});

describe('list rules', () => {
  it('limits pre-selected options to the maximum', () => {
    expect(defaultsProblem(1, 1)).toBeNull();
    expect(defaultsProblem(1, 2)).toMatch(/Only 1 option/);
  });

  it('warns about lists customers can’t complete', () => {
    expect(listWarnings({ minSelect: 0, maxSelect: 1, modifiers: [] })).toEqual(['This list has no options yet.']);
    expect(listWarnings({ minSelect: 2, maxSelect: 2, modifiers: [{ isDefault: false }] })[0]).toMatch(/only 1 options/);
  });
});

describe('moveItem', () => {
  it('swaps neighbours and refuses the ends', () => {
    expect(moveItem(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b'], 'a', 'up')).toBeNull();
    expect(moveItem(['a', 'b'], 'x', 'down')).toBeNull();
  });
});

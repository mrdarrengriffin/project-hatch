import { describe, expect, it } from 'vitest';
import {
  categoryInput,
  defaultsProblem,
  groupWarnings,
  moveItem,
  optionGroupInput,
  optionInput,
  parsePricePence,
  penceToInput,
  productInput,
  soldOutInput,
} from '../src/server/menu/validation';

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

const product = {
  categoryId: 'c1',
  name: 'Classic Burger',
  description: null,
  price: '8.50',
  allergens: ['gluten', 'milk'],
  tags: ['spicy'],
  badge: null,
  soldOut: false,
  image: null,
  removeImage: false,
};

describe('productInput', () => {
  it('accepts a product and converts the price to pence', () => {
    const r = productInput.parse(product);
    expect(r.price).toBe(850);
    expect(r.description).toBe('');
    expect(r.image).toBeNull();
  });

  it('trims the name and rejects a blank one', () => {
    expect(productInput.parse({ ...product, name: '  Fries ' }).name).toBe('Fries');
    expect(productInput.safeParse({ ...product, name: '   ' }).success).toBe(false);
  });

  it('rejects a bad price with a message for the field', () => {
    const r = productInput.safeParse({ ...product, price: '8.505' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]).toMatchObject({ path: ['price'], message: 'Enter a price like 4.50.' });
  });

  it('rejects unknown allergens, tags and badges', () => {
    expect(productInput.safeParse({ ...product, allergens: ['gluten', 'bacon'] }).success).toBe(false);
    expect(productInput.safeParse({ ...product, tags: ['keto'] }).success).toBe(false);
    expect(productInput.safeParse({ ...product, badge: 'hot' }).success).toBe(false);
    expect(productInput.parse({ ...product, badge: 'new' }).badge).toBe('new');
  });

  it('treats an empty file input as no upload', () => {
    const empty = new File([], '', { type: 'application/octet-stream' });
    expect(productInput.parse({ ...product, image: empty }).image).toBeNull();
    const photo = new File([new Uint8Array([1, 2, 3])], 'a.jpg');
    expect(productInput.parse({ ...product, image: photo }).image).toBe(photo);
  });

  it('caps the description length', () => {
    expect(productInput.safeParse({ ...product, description: 'x'.repeat(301) }).success).toBe(false);
  });
});

describe('optionGroupInput', () => {
  const group = { name: 'Choose your crust', minSelect: 1, maxSelect: 1, showImages: false };
  it('accepts min ≤ max', () => {
    expect(optionGroupInput.safeParse(group).success).toBe(true);
    expect(optionGroupInput.safeParse({ ...group, minSelect: 0, maxSelect: 3 }).success).toBe(true);
  });
  it('rejects min > max on the min field', () => {
    const r = optionGroupInput.safeParse({ ...group, minSelect: 3, maxSelect: 2 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(['minSelect']);
  });
  it('rejects max 0, negatives, fractions and silly sizes', () => {
    for (const bad of [{ maxSelect: 0 }, { minSelect: -1 }, { maxSelect: 1.5 }, { maxSelect: 21 }]) {
      expect(optionGroupInput.safeParse({ ...group, ...bad }).success).toBe(false);
    }
  });
});

describe('optionInput / categoryInput / soldOutInput', () => {
  it('parses an option with a free price', () => {
    const r = optionInput.parse({
      groupId: 'g1', name: 'No onion', price: '0', isDefault: false, soldOut: false, image: null, removeImage: false,
    });
    expect(r.price).toBe(0);
  });
  it('requires a group', () => {
    expect(optionInput.safeParse({ name: 'x', price: '0', isDefault: false, soldOut: false, removeImage: false }).success).toBe(false);
  });
  it('keeps category names short', () => {
    expect(categoryInput.safeParse({ name: 'x'.repeat(81) }).success).toBe(false);
  });
  it('needs a boolean sold-out flag', () => {
    expect(soldOutInput.safeParse({ id: 'p1', soldOut: true }).success).toBe(true);
    expect(soldOutInput.safeParse({ id: 'p1', soldOut: 'yes' }).success).toBe(false);
  });
});

describe('moveItem', () => {
  const ids = ['a', 'b', 'c'];
  it('swaps with the neighbour', () => {
    expect(moveItem(ids, 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveItem(ids, 'b', 'down')).toEqual(['a', 'c', 'b']);
  });
  it('returns null at the ends and for unknown ids', () => {
    expect(moveItem(ids, 'a', 'up')).toBeNull();
    expect(moveItem(ids, 'c', 'down')).toBeNull();
    expect(moveItem(ids, 'z', 'up')).toBeNull();
  });
  it('does not change the input', () => {
    moveItem(ids, 'b', 'up');
    expect(ids).toEqual(['a', 'b', 'c']);
  });
});

describe('group rules', () => {
  const opt = (soldOut = false, isDefault = false) => ({ soldOut, isDefault });

  it('allows up to max defaults', () => {
    expect(defaultsProblem(1, 1)).toBeNull();
    expect(defaultsProblem(1, 2)).toMatch(/Only 1 option can/);
    expect(defaultsProblem(3, 4)).toMatch(/Only 3 options can/);
  });

  it('is happy with a well-formed group', () => {
    expect(groupWarnings({ minSelect: 1, maxSelect: 1, options: [opt(false, true), opt()] })).toEqual([]);
  });

  it('warns about an empty group', () => {
    expect(groupWarnings({ minSelect: 0, maxSelect: 1, options: [] })).toEqual(['This group has no options yet.']);
  });

  it('warns when a required group cannot be satisfied', () => {
    expect(groupWarnings({ minSelect: 1, maxSelect: 1, options: [opt(true), opt(true)] })[0]).toMatch(/every option is sold out/);
    expect(groupWarnings({ minSelect: 2, maxSelect: 3, options: [opt(), opt(true)] })[0]).toMatch(/only 1 option is available/);
  });

  it('warns about too many defaults', () => {
    expect(groupWarnings({ minSelect: 0, maxSelect: 1, options: [opt(false, true), opt(false, true)] })).toHaveLength(1);
  });
});

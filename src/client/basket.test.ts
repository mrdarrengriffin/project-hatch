import { beforeEach, describe, expect, it } from 'vitest';
import { Basket, lineIsValid, type MenuData } from './basket';

const mod = (id: string, extra: Partial<{ soldOut: boolean; pricePence: number }> = {}) => ({
  id,
  name: id,
  pricePence: 0,
  soldOut: false,
  isDefault: false,
  allergens: id === 'garlic' ? (['milk'] as const).slice() : [],
  suits: [],
  imageUrl: null,
  ...extra,
});

function menu(o: { soldOut?: boolean; sauceOut?: string[]; drop?: boolean; price?: number } = {}): MenuData {
  if (o.drop) return {};
  return {
    wrap: {
      id: 'wrap',
      name: 'Falafel Wrap',
      description: '',
      allergens: ['gluten', 'sesame'],
      suits: [],
      tags: [],
      quickAdd: false,
      soldOut: o.soldOut ?? false,
      variations: [
        { id: 'reg', name: 'Regular', pricePence: o.price ?? 650, soldOut: o.soldOut ?? false },
        { id: 'big', name: 'Large', pricePence: 850, soldOut: false },
      ],
      lists: [
        {
          id: 'sauce',
          name: 'Sauce',
          description: '',
          minSelect: 1,
          maxSelect: 1,
          display: 'chips',
          modifiers: ['garlic', 'chilli'].map((id) => mod(id, { soldOut: o.sauceOut?.includes(id) })),
        },
      ],
    },
  };
}
const line = { variationId: 'reg', quantity: 1, modifierIds: ['chilli'] };

describe('lineIsValid', () => {
  it('accepts a line checkout would accept', () => expect(lineIsValid(line, menu())).toBe(true));
  it('rejects a sold-out or deleted size', () => {
    expect(lineIsValid(line, menu({ soldOut: true }))).toBe(false);
    expect(lineIsValid(line, menu({ drop: true }))).toBe(false);
  });
  it('rejects a sold-out, unknown or missing required modifier', () => {
    expect(lineIsValid(line, menu({ sauceOut: ['chilli'] }))).toBe(false);
    expect(lineIsValid({ ...line, modifierIds: ['ketchup'] }, menu())).toBe(false);
    expect(lineIsValid({ ...line, modifierIds: [] }, menu())).toBe(false);
  });
});

describe('Basket', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage;
  });

  it('names lines with their size, and combines allergens', () => {
    const b = new Basket('k', menu());
    b.add({ variationId: 'big', quantity: 2, modifierIds: ['garlic'] });
    expect(b.lineName(b.lines[0]!)).toBe('Falafel Wrap (Large)');
    expect(b.allergens(b.lines[0]!)).toEqual(['gluten', 'milk', 'sesame']);
    expect(b.total).toBe(1700);
  });

  it('keeps valid lines and names the dropped ones, even when deleted', () => {
    const b = new Basket('k', menu());
    b.add(line);
    b.add({ ...line, modifierIds: ['garlic'] });
    expect(b.setMenu(menu({ sauceOut: ['chilli'] }))).toEqual(['Falafel Wrap (Regular)']);
    expect(b.lines.map((l) => l.modifierIds)).toEqual([['garlic']]);
    expect(b.setMenu(menu({ drop: true }))).toEqual(['Falafel Wrap (Regular)']);
    expect(b.lines).toEqual([]);
  });

  it('reprices from the new menu', () => {
    const b = new Basket('k', menu());
    b.add(line);
    expect(b.setMenu(menu({ price: 700 }))).toEqual([]);
    expect(b.total).toBe(700);
  });

  it('steps a line up and down, removing it at none, never past 50', () => {
    const b = new Basket('k', menu());
    b.add(line);
    b.step(0, 1);
    expect(b.lines[0]!.quantity).toBe(2);
    b.step(0, -1);
    b.step(0, -1);
    expect(b.lines).toEqual([]);
    b.add({ ...line, quantity: 50 });
    b.step(0, 1);
    expect(b.lines[0]!.quantity).toBe(50);
    b.step(3, 1); // no such line: nothing happens
    expect(b.lines).toHaveLength(1);
  });
});

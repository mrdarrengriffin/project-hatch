import { beforeEach, describe, expect, it } from 'vitest';
import { Basket, lineIsValid, type MenuData } from '../src/client/basket';
import { audiencesFor, isAudience, type TruckEvent } from '../src/server/kds/events';

describe('audiencesFor', () => {
  it('sends order events to signed-in KDS sockets only', () => {
    const events: TruckEvent[] = [
      { type: 'order.paid', orderId: 'o1' },
      { type: 'order.status_changed', orderId: 'o1', statusId: 's1' },
    ];
    for (const e of events) expect(audiencesFor(e)).toEqual(['kds']);
  });
  it('sends menu changes to everyone', () => {
    expect(audiencesFor({ type: 'menu.changed' })).toEqual(['kds', 'menu']);
  });
  it('only accepts known audiences', () => {
    expect(isAudience('kds')).toBe(true);
    expect(isAudience('menu')).toBe(true);
    expect(isAudience('admin')).toBe(false);
    expect(isAudience(null)).toBe(false);
  });
});

const opt = (id: string, extra: Partial<{ soldOut: boolean; pricePence: number }> = {}) => ({
  id, name: id, pricePence: 0, soldOut: false, isDefault: false, imageUrl: null, ...extra,
});
function menu(overrides: { soldOut?: boolean; sauceOut?: string[]; drop?: boolean } = {}): MenuData {
  if (overrides.drop) return {};
  return {
    wrap: {
      name: 'Falafel Wrap', description: '', pricePence: 650, soldOut: overrides.soldOut ?? false,
      allergens: [], tags: [],
      groups: [{
        id: 'sauce', name: 'Sauce', minSelect: 1, maxSelect: 1, showImages: false,
        options: ['garlic', 'chilli'].map((id) => opt(id, { soldOut: overrides.sauceOut?.includes(id) })),
      }],
    },
  };
}
const line = { productId: 'wrap', quantity: 1, optionIds: ['chilli'] };

describe('lineIsValid', () => {
  it('accepts a line checkout would accept', () => expect(lineIsValid(line, menu())).toBe(true));
  it('rejects a sold-out or deleted product', () => {
    expect(lineIsValid(line, menu({ soldOut: true }))).toBe(false);
    expect(lineIsValid(line, menu({ drop: true }))).toBe(false);
  });
  it('rejects a sold-out, unknown or missing required option', () => {
    expect(lineIsValid(line, menu({ sauceOut: ['chilli'] }))).toBe(false);
    expect(lineIsValid({ ...line, optionIds: ['ketchup'] }, menu())).toBe(false);
    expect(lineIsValid({ ...line, optionIds: [] }, menu())).toBe(false);
  });
});

describe('Basket.setMenu', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage;
  });

  it('keeps valid lines and names the dropped ones, even when deleted', () => {
    const b = new Basket('k', menu());
    b.add(line);
    b.add({ ...line, optionIds: ['garlic'] });
    expect(b.setMenu(menu({ sauceOut: ['chilli'] }))).toEqual(['Falafel Wrap']);
    expect(b.lines.map((l) => l.optionIds)).toEqual([['garlic']]);
    expect(b.setMenu(menu({ drop: true }))).toEqual(['Falafel Wrap']);
    expect(b.lines).toEqual([]);
  });

  it('reprices from the new menu', () => {
    const b = new Basket('k', menu());
    b.add(line);
    const dearer = menu();
    dearer.wrap!.pricePence = 700;
    expect(b.setMenu(dearer)).toEqual([]);
    expect(b.total).toBe(700);
  });
});

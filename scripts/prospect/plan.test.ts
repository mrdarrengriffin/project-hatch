import { describe, expect, it } from 'vitest';
import { toCatalogue, type Plan } from './plan.ts';

const plan = (over: Partial<Plan> = {}): Plan => ({
  name: 'Made Up Tacos',
  slug: 'made-up-k7x2',
  lists: { salsa: { name: 'Salsa', chooseOne: true, options: [{ name: 'Mild', usual: true }, { name: 'Hot', pence: 50 }] } },
  sections: [{ name: 'Tacos', dishes: [{ name: 'Bean', pence: 700, extras: ['salsa'], tags: ['vegan'], popular: true }] }],
  ...over,
});

describe('a prospect’s plan', () => {
  it('becomes a catalogue, with allergens left for the owner', () => {
    const { catalogue, problems } = toCatalogue(plan());
    expect(problems).toEqual([]);
    expect(catalogue.items).toMatchObject([{ name: 'Bean', category: 'Tacos', allergens: [], tags: ['vegan'], badge: 'popular', variations: [{ name: '', pricePence: 700 }] }]);
    expect(catalogue.lists).toMatchObject([{ single: true, required: true, modifiers: [{ name: 'Mild', isDefault: true, pricePence: 0 }, { name: 'Hot', pricePence: 50 }] }]);
  });

  it('says what is wrong before anything is written', () => {
    const { problems } = toCatalogue(
      plan({ slug: 'guessable', sections: [{ name: 'Tacos', dishes: [{ name: 'Bean', pence: 7.5, extras: ['cheese'] }, { name: 'Bean', pence: 700 }] }] }),
    );
    expect(problems).toHaveLength(4);
  });
});

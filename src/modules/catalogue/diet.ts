import type { Allergen, DietaryTag } from './labels';

/** What a customer can say they eat on the kiosk's "Dietary needs?" (#17). Gluten free is the Gluten allergen instead. */
export type Diet = 'vegetarian' | 'vegan';
export const DIETS: Record<Diet, string> = { vegetarian: 'Vegetarian', vegan: 'Vegan' };

/**
 * What an extra is fit for, set on the extra. It starts as not set, which suits no diet, so an extra nobody has looked
 * at ("Add bacon" from an import) never passes the vegan or vegetarian filter (#46, D68).
 */
export type ExtraDiet = 'unset' | 'vegan' | 'vegetarian' | 'meat';
export const EXTRA_DIETS: Record<ExtraDiet, string> = {
  unset: 'Not set yet (suits no diet)',
  vegan: 'Vegans and vegetarians',
  vegetarian: 'Vegetarians, not vegans',
  meat: 'Neither (meat or fish)',
};

/** Allergens that rule a diet out whatever the tag or setting says, catching a slip (a "vegan" dish with milk). */
const NOT_VEGETARIAN: readonly Allergen[] = ['fish', 'crustaceans', 'molluscs'];
const NOT_VEGAN: readonly Allergen[] = [...NOT_VEGETARIAN, 'milk', 'eggs'];

const clash = (allergens: readonly Allergen[], diet: Diet) => allergens.some((a) => (diet === 'vegan' ? NOT_VEGAN : NOT_VEGETARIAN).includes(a));

/** The diets a dish suits: only those it's tagged with (vegan counts as vegetarian), so an untagged dish suits neither. */
export function dishSuits(tags: readonly DietaryTag[], allergens: readonly Allergen[]): Diet[] {
  const vegan = tags.includes('vegan') && !clash(allergens, 'vegan');
  const vegetarian = (vegan || tags.includes('vegetarian') || tags.includes('vegan')) && !clash(allergens, 'vegetarian');
  return [...(vegetarian ? (['vegetarian'] as const) : []), ...(vegan ? (['vegan'] as const) : [])];
}

/** The diets an extra suits: its setting, less any its allergens rule out. */
export function extraSuits(diet: ExtraDiet, allergens: readonly Allergen[]): Diet[] {
  const vegetarian = (diet === 'vegan' || diet === 'vegetarian') && !clash(allergens, 'vegetarian');
  const vegan = diet === 'vegan' && vegetarian && !clash(allergens, 'vegan');
  return [...(vegetarian ? (['vegetarian'] as const) : []), ...(vegan ? (['vegan'] as const) : [])];
}

/** An extra as the filter sees it. */
interface FilterExtra {
  isDefault: boolean;
  allergens: readonly Allergen[];
  suits: readonly Diet[];
}

/**
 * What the dietary filter judges a dish on (#46, D68): its own allergens and diet, plus what comes with it whatever the
 * customer picks. A default extra counts (it's in the dish unless taken off), and so does anything every option of a
 * required list has in common (if every bun has gluten, the burger has gluten).
 */
export function dishForFilter(
  own: { allergens: readonly Allergen[]; suits: readonly Diet[] },
  lists: readonly { minSelect: number; modifiers: readonly FilterExtra[] }[],
): { allergens: Allergen[]; suits: Diet[] } {
  const allergens = new Set<Allergen>(own.allergens);
  let suits = new Set<Diet>(own.suits);
  const keep = (only: Iterable<Diet>) => (suits = new Set([...suits].filter((d) => [...only].includes(d))));
  for (const l of lists) {
    for (const m of l.modifiers.filter((m) => m.isDefault)) {
      m.allergens.forEach((a) => allergens.add(a));
      keep(m.suits);
    }
    if (l.minSelect < 1 || !l.modifiers.length) continue;
    const [first, ...rest] = l.modifiers;
    first!.allergens.filter((a) => rest.every((m) => m.allergens.includes(a))).forEach((a) => allergens.add(a));
    // A diet survives if at least one option suits it.
    keep(new Set(l.modifiers.flatMap((m) => m.suits)));
  }
  return { allergens: [...allergens], suits: [...suits] };
}

/** What this customer eats and avoids: chosen on the kiosk, or remembered on their own phone (#40). */
export interface Needs {
  eats: Diet | null;
  avoid: ReadonlySet<Allergen>;
}
/** A dish or an extra, as the browser knows it. A dish also says whether staff checked its allergens (#46). */
export interface Suitable {
  allergens: readonly Allergen[];
  suits: readonly Diet[];
  filterAllergens?: readonly Allergen[];
  checked?: boolean;
}

/**
 * Why it doesn't suit them, in English ("Not vegan", "Contains milk", "Ask us about allergens"), one reason each; empty
 * when it suits. The kiosk and the phone both ask this, so neither can call a dish safe when the other doesn't (D68).
 */
export function whyNot(x: Suitable, needs: Needs): { diet: string; contains: Allergen[]; ask: string } {
  return {
    diet: needs.eats && !x.suits.includes(needs.eats) ? `Not ${needs.eats}` : '',
    contains: (x.filterAllergens ?? x.allergens).filter((a) => needs.avoid.has(a)),
    ask: x.checked === false && needs.avoid.size > 0 ? 'Ask us about allergens' : '',
  };
}

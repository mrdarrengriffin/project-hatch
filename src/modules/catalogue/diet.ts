import type { Allergen, DietaryTag } from './labels';

/** What a customer can say they eat on the kiosk's "Dietary needs?" (#17). Gluten free is the Gluten allergen instead. */
export type Diet = 'vegetarian' | 'vegan';
export const DIETS: Record<Diet, string> = { vegetarian: 'Vegetarian', vegan: 'Vegan' };

/** What an extra is fit for, set on the extra: most extras (sauces, "No onion") suit everyone, so that's the default. */
export type ExtraDiet = 'vegan' | 'vegetarian' | 'meat';
export const EXTRA_DIETS: Record<ExtraDiet, string> = {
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
  const vegetarian = diet !== 'meat' && !clash(allergens, 'vegetarian');
  const vegan = diet === 'vegan' && vegetarian && !clash(allergens, 'vegan');
  return [...(vegetarian ? (['vegetarian'] as const) : []), ...(vegan ? (['vegan'] as const) : [])];
}

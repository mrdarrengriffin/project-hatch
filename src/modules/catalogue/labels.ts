/** The 14 allergens UK food businesses must declare (Food Information Regulations 2014). */
export const ALLERGENS = {
  celery: 'Celery',
  gluten: 'Cereals containing gluten',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  lupin: 'Lupin',
  milk: 'Milk',
  molluscs: 'Molluscs',
  mustard: 'Mustard',
  nuts: 'Tree nuts',
  peanuts: 'Peanuts',
  sesame: 'Sesame',
  soya: 'Soya',
  sulphites: 'Sulphur dioxide / sulphites',
} as const;
export type Allergen = keyof typeof ALLERGENS;

/** One-word names for tight spaces (kiosk menu tags); the full names above stay the legal wording. */
export const ALLERGEN_SHORT: Record<Allergen, string> = {
  celery: 'Celery',
  gluten: 'Gluten',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  lupin: 'Lupin',
  milk: 'Milk',
  molluscs: 'Molluscs',
  mustard: 'Mustard',
  nuts: 'Nuts',
  peanuts: 'Peanuts',
  sesame: 'Sesame',
  soya: 'Soya',
  sulphites: 'Sulphites',
};

export const DIETARY_TAGS = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  'gluten-free': 'Gluten free',
  spicy: 'Spicy',
} as const;
export type DietaryTag = keyof typeof DIETARY_TAGS;

/** Short promo label on a product tile. */
export const BADGES = { new: 'New!', sale: 'Sale!', popular: 'Popular' } as const;
export type Badge = keyof typeof BADGES;

/** Allergens in their legal-list order, for showing combined lists consistently. */
export const ALLERGEN_ORDER = Object.keys(ALLERGENS) as Allergen[];

/**
 * Icons for sizes and extras (#34): which drawings there are, what they're called, and the words that suggest them.
 * The drawings themselves are in `drawings.ts` (server-side); the browser draws them with `iconHtml` (render.ts).
 *
 * A stored icon is a drawing's id (`cheese`), or `no:` and an id (`no:onion`) for a removal: the drawing crossed out.
 */

export interface IconInfo {
  id: string;
  name: string;
  group: IconGroup;
  /** Lower-case words in a size or extra's name that suggest this icon, most specific first. */
  words: string[];
}

export type IconGroup = 'pizza' | 'burgers' | 'drinks' | 'dips' | 'toppings' | 'spice';

export const ICON_GROUPS: Record<IconGroup, string> = {
  pizza: 'Pizza',
  burgers: 'Burgers and sides',
  drinks: 'Drinks',
  dips: 'Dips',
  toppings: 'Toppings',
  spice: 'How spicy',
};

const i = (id: string, name: string, group: IconGroup, words: string[] = []): IconInfo => ({ id, name, group, words });

export const ICONS: IconInfo[] = [
  i('pizza-s', 'Pizza, small', 'pizza', ['7"', '8"', '9"', '10"', '7 inch', '8 inch', '9 inch', '10 inch', 'small pizza']),
  i('pizza-m', 'Pizza, medium', 'pizza', ['11"', '12"', '11 inch', '12 inch', 'medium pizza']),
  i('pizza-l', 'Pizza, large', 'pizza', ['13"', '14"', '16"', '18"', '13 inch', '14 inch', '16 inch', '18 inch', 'large pizza', 'pizza']),
  i('crust-classic', 'Classic crust', 'pizza', ['classic', 'regular crust', 'deep', 'pan']),
  i('crust-thin', 'Thin crust', 'pizza', ['thin', 'crispy base']),
  i('crust-stuffed', 'Stuffed crust', 'pizza', ['stuffed']),
  i('pizza-slice', 'Pizza slice', 'pizza', ['slice']),
  i('burger-1', 'Burger, single', 'burgers', ['single', 'burger']),
  i('burger-2', 'Burger, double', 'burgers', ['double']),
  i('burger-3', 'Burger, triple', 'burgers', ['triple']),
  i('fries-s', 'Fries, small', 'burgers', ['small fries', 'small chips']),
  i('fries-m', 'Fries, regular', 'burgers', ['regular fries', 'regular chips', 'fries', 'chips']),
  i('fries-l', 'Fries, large', 'burgers', ['large fries', 'large chips']),
  i('hotdog', 'Hot dog', 'burgers', ['hot dog', 'hotdog', 'sausage', 'frank']),
  i('nuggets', 'Chicken bites', 'burgers', ['nugget', 'chicken bite', 'popcorn chicken', 'tender', 'wings', 'chicken']),
  i('onion-rings', 'Onion rings', 'burgers', ['onion ring']),
  i('cup-s', 'Cup, small', 'drinks', ['small drink', 'small cup']),
  i('cup-m', 'Cup, medium', 'drinks', ['medium drink', 'regular drink', 'soft drink', 'fountain', 'cup']),
  i('cup-l', 'Cup, large', 'drinks', ['large drink', 'large cup']),
  i('can', 'Can', 'drinks', ['can', 'cola', 'coke', 'lemonade', 'soda', 'fizzy']),
  i('bottle', 'Bottle of water', 'drinks', ['water']),
  i('glass-bottle', 'Glass bottle', 'drinks', ['bottle', 'beer', 'cider', 'kombucha']),
  i('coffee', 'Coffee', 'drinks', ['coffee', 'latte', 'cappuccino', 'flat white', 'americano', 'espresso', 'tea', 'hot chocolate']),
  i('juice', 'Juice', 'drinks', ['juice', 'smoothie', 'orange']),
  i('dip-ketchup', 'Ketchup', 'dips', ['ketchup', 'tomato sauce']),
  i('dip-mayo', 'Mayo', 'dips', ['mayo', 'aioli', 'dip', 'sauce']),
  i('dip-bbq', 'BBQ sauce', 'dips', ['bbq', 'barbecue', 'brown sauce', 'gravy']),
  i('dip-garlic', 'Garlic mayo', 'dips', ['garlic']),
  i('cheese', 'Cheese', 'toppings', ['cheese', 'cheddar', 'mozzarella', 'halloumi', 'feta', 'parmesan']),
  i('bacon', 'Bacon', 'toppings', ['bacon', 'ham']),
  i('egg', 'Fried egg', 'toppings', ['egg']),
  i('onion', 'Onion', 'toppings', ['onion']),
  i('jalapeno', 'Jalapeños', 'toppings', ['jalapeño', 'jalapeno', 'green chilli', 'peppers']),
  i('mushroom', 'Mushrooms', 'toppings', ['mushroom']),
  i('pepperoni', 'Pepperoni', 'toppings', ['pepperoni', 'salami', 'chorizo', 'nduja', 'meat']),
  i('lettuce', 'Lettuce', 'toppings', ['lettuce', 'salad', 'leaves', 'rocket', 'spinach', 'greens']),
  i('tomato', 'Tomato', 'toppings', ['tomato']),
  i('avocado', 'Avocado', 'toppings', ['avocado', 'avo', 'guacamole', 'guac']),
  i('spice-1', 'Mild', 'spice', ['mild', 'a little spicy']),
  i('spice-2', 'Medium hot', 'spice', ['medium hot', 'medium spicy', 'spicy']),
  i('spice-3', 'Hot', 'spice', ['extra hot', 'very hot', 'hot', 'chilli', 'chili']),
];

const BY_ID = new Map(ICONS.map((x) => [x.id, x]));

export const iconInfo = (id: string) => BY_ID.get(id);

/** The drawing an icon value uses, and whether it's crossed out; null for an unknown or empty value. */
export function iconParts(value: string | null | undefined): { id: string; crossed: boolean } | null {
  if (!value) return null;
  const crossed = value.startsWith('no:');
  const id = crossed ? value.slice(3) : value;
  return BY_ID.has(id) ? { id, crossed } : null;
}

export const isIconValue = (value: string) => iconParts(value) !== null;

/** What an icon value is called, for the admin: "Cheese", "No onion". */
export function iconName(value: string | null | undefined): string {
  const p = iconParts(value);
  if (!p) return '';
  const name = BY_ID.get(p.id)!.name;
  return p.crossed ? `No ${name.toLowerCase()}` : name;
}

const REMOVAL = /^(no|without|hold( the)?|remove)\s+/i;

/**
 * An icon to suggest for a size or extra's name, or null: "Double" → burger-2, "Extra cheese" → cheese,
 * "No onion" → no:onion, '12"' → pizza-m. `context` (the item's name) settles a bare size word: "Large" on a pizza is a
 * large pizza, on fries large fries, on a drink a large cup.
 */
export function suggestIcon(name: string, context = ''): string | null {
  const raw = name.trim().toLowerCase().replace(/[’']/g, "'");
  if (!raw) return null;
  const crossed = REMOVAL.test(raw);
  const text = raw.replace(REMOVAL, '');
  const id = byWords(text) ?? bySize(text, context.toLowerCase());
  return id ? (crossed ? `no:${id}` : id) : null;
}

function byWords(text: string): string | null {
  // The longest matching phrase wins, so "onion rings" beats "onion" and "garlic mayo" beats "mayo".
  let best: { id: string; len: number } | null = null;
  for (const icon of ICONS) {
    for (const w of icon.words) {
      if (w.length > (best?.len ?? 0) && hasPhrase(text, w)) best = { id: icon.id, len: w.length };
    }
  }
  return best?.id ?? null;
}

const hasPhrase = (text: string, phrase: string) => {
  const at = text.indexOf(phrase);
  if (at < 0) return false;
  // Whole words only ("ham" isn't in "shamrock"), allowing plurals ("mushrooms").
  const before = at === 0 || !/[a-z0-9]/.test(text[at - 1]!);
  const after = text.slice(at + phrase.length);
  return before && (!/^[a-z0-9]/.test(after) || /^(s|es)\b/.test(after));
};

const SIZES: [RegExp, 0 | 1 | 2][] = [
  [/\b(small|mini|kids?|junior)\b/, 0],
  [/\b(medium|regular|standard)\b/, 1],
  [/\b(large|big|giant|family|xl)\b/, 2],
];

function bySize(text: string, context: string): string | null {
  const step = SIZES.find(([re]) => re.test(text))?.[1];
  if (step === undefined) return null;
  const kind = /pizza/.test(context) ? 'pizza' : /fries|chips/.test(context) ? 'fries' : /drink|cola|lemonade|soda|juice|cup/.test(context) ? 'cup' : null;
  if (!kind) return null;
  return `${kind}-${'sml'[step]}`;
}

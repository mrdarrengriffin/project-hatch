import { isIconValue } from './item-icons';
import { AppError } from '~/server/errors';
import { fromLondonInput } from '~/server/time';
import { z } from 'astro/zod';
import { ALLERGENS, BADGES, DIETARY_TAGS, type Allergen, type Badge, type DietaryTag } from '~/modules/catalogue/labels';

/** Highest price an owner can enter for a product or option: £10,000. */
export const MAX_PRICE_PENCE = 1_000_000;
/** Most options a group can ask the customer to pick. */
export const MAX_GROUP_SELECT = 20;

/**
 * Owner-typed price → integer pence. Accepts "4.50", "£4.50", "4", "4.5", " 0 ".
 * Returns null for anything else (negative, more than 2 decimals, too large, text).
 */
export function parsePricePence(input: string): number | null {
  const m = /^£?\s*(\d{1,7})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const pence = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return pence <= MAX_PRICE_PENCE ? pence : null;
}

/** Pence → the value shown in a price input ("4.50"). */
export function penceToInput(pence: number): string {
  return (pence / 100).toFixed(2);
}

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1, 'Enter a name.').max(80, 'Keep the name under 80 characters.');
const price = z
  .string()
  .transform((s, ctx) => {
    const pence = parsePricePence(s);
    if (pence === null) {
      ctx.addIssue({ code: 'custom', message: 'Enter a price like 4.50.' });
      return z.NEVER;
    }
    return pence;
  });
/** Form inputs arrive as null when left empty. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .nullable()
    .transform((s) => s ?? '');
/** An `<input type="file">` with nothing chosen still sends an empty File; treat it as no upload. */
const upload = z
  .instanceof(File)
  .nullish()
  .transform((f) => (f && f.size > 0 ? f : null));

const keysOf = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const allergen = z.enum(keysOf(ALLERGENS)) as z.ZodType<Allergen>;
const dietaryTag = z.enum(keysOf(DIETARY_TAGS)) as z.ZodType<DietaryTag>;
const badge = z.enum(keysOf(BADGES)) as z.ZodType<Badge>;

/** Optional money: blank = not set (null). */
const optionalPrice = z
  .string()
  .nullish()
  .transform((s, ctx) => {
    if (!s || !s.trim()) return null;
    const pence = parsePricePence(s);
    if (pence === null) {
      ctx.addIssue({ code: 'custom', message: 'Enter an amount like 1.25, or leave it blank.' });
      return z.NEVER;
    }
    return pence;
  });
const select = z.number().int().min(0).max(MAX_GROUP_SELECT);

/** When sale prices stop, from a `datetime-local` field in London time; blank = no end. */
const saleEnds = z
  .string()
  .nullish()
  .transform((s, ctx) => {
    if (!s || !s.trim()) return null;
    const ms = fromLondonInput(s);
    if (ms === null) {
      ctx.addIssue({ code: 'custom', message: 'Enter a date and time, or leave it blank.' });
      return z.NEVER;
    }
    return ms;
  });

export const categoryInput = z.object({ id: id.nullish(), name });

export const itemInput = z.object({
  id: id.nullish(),
  categoryId: id,
  name,
  description: optionalText(300),
  allergens: z.array(allergen).max(14).default([]),
  tags: z.array(dietaryTag).max(10).default([]),
  badge: badge.nullable(),
  quickAdd: z.boolean(),
  /** Staff have checked the allergens (#46). */
  allergensChecked: z.boolean(),
  /** When the sale prices stop, from a `datetime-local` field in London time; blank = no end. */
  saleEnds,
  /** Price of the first size, when creating an item. */
  price: optionalPrice,
  image: upload,
  removeImage: z.boolean(),
});
export type ItemInput = z.output<typeof itemInput>;

/** A drawing for a size or extra (#34); blank = none. */
const icon = z
  .string()
  .trim()
  .max(40)
  .transform((v) => v || null)
  .refine((v) => v === null || isIconValue(v), { message: 'Pick an icon from the list.' })
  .nullish()
  .transform((v) => v ?? null);

export const variationInput = z
  .object({
    id: id.nullish(),
    itemId: id,
    name: optionalText(40),
    price,
    /** On sale for (#19); blank = not on sale. */
    salePrice: optionalPrice,
    cost: optionalPrice,
    taxRateId: id.nullish(),
    sku: optionalText(40),
    icon,
  })
  .refine((v) => v.salePrice === null || v.salePrice < v.price, { message: 'The sale price must be less than the usual price.', path: ['salePrice'] });
export type VariationInput = z.output<typeof variationInput>;

export const modifierListInput = z
  .object({
    id: id.nullish(),
    name,
    description: optionalText(200),
    minSelect: select,
    maxSelect: select.min(1),
    display: z.enum(['chips', 'images']),
  })
  .refine((g) => g.minSelect <= g.maxSelect, { error: 'The minimum can’t be more than the maximum.', path: ['minSelect'] });
export type ModifierListInput = z.output<typeof modifierListInput>;

export const modifierInput = z.object({
  id: id.nullish(),
  listId: id,
  name,
  shortDescription: optionalText(120),
  price,
  cost: optionalPrice,
  allergens: z.array(allergen).max(14).default([]),
  diet: z.enum(['unset', 'vegan', 'vegetarian', 'meat']).default('unset'),
  isDefault: z.boolean(),
  icon,
  image: upload,
  removeImage: z.boolean(),
});
export type ModifierInput = z.output<typeof modifierInput>;

export const itemListInput = z.object({ itemId: id, listId: id });
export const itemListMoveInput = itemListInput.extend({ direction: z.enum(['up', 'down']) });
/** Per-item min/max for a list; blank = the list's own. */
export const itemListRulesInput = itemListInput.extend({ minSelect: select.nullable(), maxSelect: select.min(1).nullable() });

/** Per-item changes to a shared modifier. */
export const overrideInput = z.object({
  itemId: id,
  modifierId: id,
  price: optionalPrice,
  isDefault: z.enum(['inherit', 'yes', 'no']),
  hidden: z.boolean(),
});
export type OverrideInput = z.output<typeof overrideInput>;

export const menuInput = z.object({ id: id.nullish(), brandId: id, name, isDefault: z.boolean() });
export const sectionInput = z.object({ id: id.nullish(), menuId: id, name });
export const menuItemInput = z.object({ sectionId: id, itemId: id });
export const menuItemMoveInput = menuItemInput.extend({ direction: z.enum(['up', 'down']) });

export const moveInput = z.object({ id, direction: z.enum(['up', 'down']) });
export const idInput = z.object({ id });
export const soldOutInput = z.object({ brandId: id, target: z.enum(['item', 'variation', 'modifier']), targetId: id, soldOut: z.boolean() });

/**
 * Move `id` one place up or down in an ordered list. Returns the new order, or null when it can't move
 * (unknown id, already first/last). Callers then store each item's index as its sort.
 */
export function moveItem(ids: readonly string[], id: string, direction: 'up' | 'down'): string[] | null {
  const from = ids.indexOf(id);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export interface ListShape {
  minSelect: number;
  maxSelect: number;
  modifiers: readonly { isDefault: boolean }[];
}

/** More pre-selected options than the customer may pick would leave the kiosk in an invalid state. */
export function defaultsProblem(maxSelect: number, defaultCount: number): string | null {
  return defaultCount > maxSelect
    ? `Only ${maxSelect} option${maxSelect === 1 ? '' : 's'} can be pre-selected in this list.`
    : null;
}

/** Things the owner should fix about a list before customers meet it. Not errors: lists are built up one option at a time. */
export function listWarnings(l: ListShape): string[] {
  const warnings: string[] = [];
  if (l.modifiers.length === 0) warnings.push('This list has no options yet.');
  else if (l.minSelect > l.modifiers.length) {
    warnings.push(`Customers must choose ${l.minSelect}, but there are only ${l.modifiers.length} options.`);
  }
  const problem = defaultsProblem(l.maxSelect, l.modifiers.filter((m) => m.isDefault).length);
  if (problem) warnings.push(problem);
  return warnings;
}

/** Several ticked items at once from the Items list (#37). `amount` is a percentage or money, as `cut` says. */
export const bulkItemsInput = z.object({
  ids: z.array(id).min(1, 'Tick at least one item.').max(500),
  do: z.enum(['soldOut', 'backOn', 'move', 'sale', 'endSale']),
  categoryId: id.nullish(),
  cut: z.enum(['percent', 'off', 'price']).nullish(),
  amount: z.string().max(20).nullish(),
  saleEnds,
});

/** One item's sold-out switch: at one brand, or at every brand when none is given. */
export const itemSoldOutInput = z.object({ itemId: id, soldOut: z.enum(['yes', 'no']) });

/** Portions per dish (#58), from fields named `p:<item id>`: whole numbers from 0 to 50. */
export function portionsFromForm(form: FormData): Map<string, number> {
  const out = new Map<string, number>();
  for (const [key, value] of form) {
    if (!key.startsWith('p:')) continue;
    if (typeof value !== 'string' || !/^\d{1,2}$/.test(value.trim()) || +value > 50) throw new AppError('Portions are whole numbers from 0 to 50.');
    out.set(key.slice(2), +value);
  }
  return out;
}

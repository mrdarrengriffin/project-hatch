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

export const categoryInput = z.object({
  id: id.nullish(),
  name,
});

export const productInput = z.object({
  id: id.nullish(),
  categoryId: id,
  name,
  description: optionalText(300),
  price,
  allergens: z.array(allergen).max(14).default([]),
  tags: z.array(dietaryTag).max(10).default([]),
  badge: badge.nullable(),
  soldOut: z.boolean(),
  image: upload,
  removeImage: z.boolean(),
});
export type ProductInput = z.output<typeof productInput>;

export const optionGroupInput = z
  .object({
    id: id.nullish(),
    name,
    minSelect: z.number().int().min(0).max(MAX_GROUP_SELECT),
    maxSelect: z.number().int().min(1).max(MAX_GROUP_SELECT),
    showImages: z.boolean(),
  })
  .refine((g) => g.minSelect <= g.maxSelect, {
    message: 'The minimum can’t be more than the maximum.',
    path: ['minSelect'],
  });
export type OptionGroupInput = z.output<typeof optionGroupInput>;

export const optionInput = z.object({
  id: id.nullish(),
  groupId: id,
  name,
  price,
  isDefault: z.boolean(),
  soldOut: z.boolean(),
  image: upload,
  removeImage: z.boolean(),
});
export type OptionInput = z.output<typeof optionInput>;

export const moveInput = z.object({ id, direction: z.enum(['up', 'down']) });
export const idInput = z.object({ id });
export const productGroupInput = z.object({ productId: id, groupId: id });
export const productGroupMoveInput = productGroupInput.extend({ direction: z.enum(['up', 'down']) });
export const soldOutInput = z.object({ id, soldOut: z.boolean() });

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

export interface GroupShape {
  minSelect: number;
  maxSelect: number;
  options: readonly { soldOut: boolean; isDefault: boolean }[];
}

/** More pre-selected options than the customer may pick would leave the kiosk in an invalid state. */
export function defaultsProblem(maxSelect: number, defaultCount: number): string | null {
  return defaultCount > maxSelect
    ? `Only ${maxSelect} option${maxSelect === 1 ? '' : 's'} can be pre-selected in this group.`
    : null;
}

/**
 * Things the owner should fix about a group before customers meet it. Not errors: a group is built up
 * one option at a time, and sold-out states change during service.
 */
export function groupWarnings(g: GroupShape): string[] {
  const warnings: string[] = [];
  const available = g.options.filter((o) => !o.soldOut).length;
  if (g.options.length === 0) warnings.push('This group has no options yet.');
  else if (g.minSelect > 0 && available < g.minSelect) {
    warnings.push(
      available === 0
        ? 'Customers must choose from this group, but every option is sold out, so products using it can’t be ordered.'
        : `Customers must choose ${g.minSelect}, but only ${available} option${available === 1 ? ' is' : 's are'} available.`,
    );
  }
  const defaults = g.options.filter((o) => o.isDefault).length;
  const problem = defaultsProblem(g.maxSelect, defaults);
  if (problem) warnings.push(problem);
  return warnings;
}

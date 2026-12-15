import { z } from 'astro/zod';

const name = z.string().trim().min(1, 'Enter a name.').max(80);
const id = z.string().min(1);
const wholeOrBlank = (max: number) =>
  z.preprocess((v) => (v === '' || v === undefined || v === null ? null : Number(v)), z.number().int().min(0).max(max).nullable());

/** Pounds as typed ("1.10") → pence; blank → null. */
export const poundsOrBlank = z.preprocess((v) => {
  if (v === '' || v === undefined || v === null) return null;
  const n = Number(String(v).replace(/[£,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}, z.number().int('Enter an amount like 1.25.').min(0).max(1_000_00).nullable());

export const ingredientInput = z.object({
  id: id.optional(),
  name,
  unit: z.enum(['each', 'g', 'ml']),
  unitCost: poundsOrBlank,
  lowStockAt: wholeOrBlank(1_000_000),
});
export type IngredientInput = z.infer<typeof ingredientInput>;

/** A recipe line on a variation (positive) or a modifier (may be negative: "No bun" gives one back). */
export const recipeLineInput = z
  .object({
    target: z.enum(['variation', 'modifier']),
    targetId: id,
    ingredientId: id,
    qty: z.coerce.number().int('Whole numbers only.').min(-10_000).max(10_000),
  })
  .refine((v) => v.qty !== 0, { message: 'Enter a quantity.', path: ['qty'] })
  .refine((v) => v.target === 'modifier' || v.qty > 0, { message: 'A size uses a positive amount.', path: ['qty'] });
export type RecipeLineInput = z.infer<typeof recipeLineInput>;

export const recipeRemoveInput = z.object({ target: z.enum(['variation', 'modifier']), targetId: id, ingredientId: id });

const formList = <T extends z.ZodType>(item: T) => z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(item));

/**
 * Counted quantities for a truck. Only rows someone changed are sent, so a form left open during service
 * can't undo sales. Blank = not tracked on this truck.
 */
export const countsInput = z
  .object({
    brandId: id,
    ids: formList(id),
    quantities: formList(z.preprocess((v) => (v === '' ? null : Number(v)), z.number().int('Whole numbers only.').min(0, 'Counts can’t be negative.').max(1_000_000).nullable())),
  })
  .refine((v) => v.ids.length === v.quantities.length, { message: 'Every changed row needs a count.' });

/** A delivery (adds) or waste (takes away, with a reason) on one truck. */
export const movementInput = z.object({
  brandId: id,
  ingredientId: id,
  kind: z.enum(['delivery', 'waste']),
  qty: z.coerce.number().int('Whole numbers only.').min(1, 'Enter how many.').max(1_000_000),
  reasonId: z.string().optional(),
  note: z.string().trim().max(200).default(''),
});
export type MovementInput = z.infer<typeof movementInput>;

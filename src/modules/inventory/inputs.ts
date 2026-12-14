import { z } from 'astro/zod';

/** Largest count or recipe amount (a million grams is a tonne). */
export const MAX_STOCK = 1_000_000;

const id = z.string().min(1).max(64);

export const stockItemInput = z.object({
  id: id.nullish(),
  name: z.string().trim().min(1, 'Enter a name.').max(80, 'Keep the name under 80 characters.'),
  unit: z.enum(['each', 'g']),
  lowStockAt: z.number().int().min(0).max(MAX_STOCK).nullable(),
});
export type StockItemInput = z.output<typeof stockItemInput>;

/** Counts for several items at once (start of service). Parallel arrays, as an HTML form sends them. */
export const countsInput = z
  .object({
    ids: z.array(id).min(1).max(500),
    quantities: z.array(z.number().int('Counts are whole numbers.').min(0, 'Counts can’t be negative.').max(MAX_STOCK)),
  })
  .refine((c) => c.ids.length === c.quantities.length, { message: 'Every item needs a count.', path: ['quantities'] });

const recipeOwner = { kind: z.enum(['product', 'option']), ownerId: id, stockItemId: id };

/** One recipe line. Products use stock (positive); options may also give it back ("No cheese": -1). */
export const recipeLineInput = z
  .object({ ...recipeOwner, qty: z.number().int('Use whole numbers.').min(-MAX_STOCK).max(MAX_STOCK) })
  .refine((r) => r.qty !== 0, { message: 'Enter an amount other than 0.', path: ['qty'] })
  .refine((r) => r.kind === 'option' || r.qty > 0, { message: 'A product’s recipe uses stock: enter more than 0.', path: ['qty'] });
export type RecipeLineInput = z.output<typeof recipeLineInput>;

export const recipeRemoveInput = z.object(recipeOwner);

import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { deleteTaxRate, moveTaxRate, saveTaxRate } from './tax-rates';
import { percentToBp } from './vat';

const id = z.string().min(1);
const OWNER = can('owner');

/** Settings, VAT rates (the owner's). Typed as a percent; stored in basis points. */
export const taxRateActions = {
  saveTaxRate: defineAction({
    accept: 'form',
    input: z.object({
      id: id.nullish(),
      name: z.string().trim().min(1, 'Give the rate a name.').max(40),
      rate: z
        .string()
        .transform((r) => percentToBp(r))
        .pipe(z.number({ error: 'Enter a rate from 0 to 100, like 20 or 5.' })),
    }),
    handler: guarded(OWNER, async ({ id, name, rate }, ctx) => ({ id: await saveTaxRate(ctx, { id, name, rateBp: rate }) })),
  }),
  moveTaxRate: defineAction({
    accept: 'form',
    input: z.object({ id, direction: z.enum(['up', 'down']) }),
    handler: guarded(OWNER, ({ id, direction }, ctx) => moveTaxRate(ctx, id, direction)),
  }),
  deleteTaxRate: defineAction({
    accept: 'form',
    input: z.object({ id }),
    handler: guarded(OWNER, ({ id }, ctx) => deleteTaxRate(ctx, id)),
  }),
};

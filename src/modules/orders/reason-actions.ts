import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { moveReason, removeReason, saveReason } from './reasons';

const id = z.string().min(1);
const SETTINGS = can('settings');

/** Settings, Reasons: what staff choose from when they cancel, refund, give free or throw stock away. */
export const reasonActions = {
  saveReason: defineAction({
    accept: 'form',
    input: z.object({
      id: id.nullish(),
      kind: z.enum(['void', 'refund', 'comp', 'waste']),
      label: z.string().trim().min(1, 'Enter the reason.').max(40),
    }),
    handler: guarded(SETTINGS, async (input, ctx) => ({ id: await saveReason(ctx, input) })),
  }),
  moveReason: defineAction({
    accept: 'form',
    input: z.object({ id, direction: z.enum(['up', 'down']) }),
    handler: guarded(SETTINGS, ({ id, direction }, ctx) => moveReason(ctx, id, direction)),
  }),
  removeReason: defineAction({
    accept: 'form',
    input: z.object({ id }),
    handler: guarded(SETTINGS, ({ id }, ctx) => removeReason(ctx, id)),
  }),
};

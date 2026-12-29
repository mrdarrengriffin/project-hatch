import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { AppError } from '~/server/errors';
import { weekFromForm } from './hours';
import { listLocations } from './service';
import { addClosure, moveLocation, removeClosure, saveLocation, saveWeek, setLocationActive } from './locations';

const id = z.string().min(1);
const OWNER = can('owner');
/** One place, or blank for everywhere. */
const place = z.string().nullish().transform((v) => v || null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.');

/** Settings, Locations and Opening hours (the owner's): where you trade, when, and days you're closed. */
export const locationActions = {
  saveLocation: defineAction({
    accept: 'form',
    input: z.object({
      id: id.nullish(),
      name: z.string().trim().min(1, 'Give the location a name.').max(60),
      address: z.string().trim().max(200).nullish(),
      notes: z.string().trim().max(500).nullish(),
      // Only shown while customers can order ahead; a tick-box alone can't say "not shown" from "not ticked".
      bookAheadShown: z.string().nullish(),
      bookAhead: z.string().nullish(),
    }),
    handler: guarded(OWNER, async ({ id, name, address, notes, bookAheadShown, bookAhead }, ctx) => ({
      id: await saveLocation(ctx, { id, name, address: address ?? '', notes: notes ?? '', bookAhead: bookAheadShown ? !!bookAhead : undefined }),
    })),
  }),
  setLocationActive: defineAction({
    accept: 'form',
    input: z.object({ id, active: z.enum(['true', 'false']).transform((v) => v === 'true') }),
    handler: guarded(OWNER, ({ id, active }, ctx) => setLocationActive(ctx, id, active)),
  }),
  moveLocation: defineAction({
    accept: 'form',
    input: z.object({ id, direction: z.enum(['up', 'down']) }),
    handler: guarded(OWNER, ({ id, direction }, ctx) => moveLocation(ctx, id, direction)),
  }),
  /** The whole week at once, each opening with its place (`weekFromForm`). */
  saveWeek: defineAction({
    accept: 'form',
    input: z.instanceof(FormData),
    handler: guarded(OWNER, async (form: FormData, ctx) => {
      const read = weekFromForm(form.entries(), await listLocations(ctx, { activeOnly: true }));
      if ('error' in read) throw new AppError(read.error);
      await saveWeek(ctx, read.week);
    }),
  }),
  addClosure: defineAction({
    accept: 'form',
    input: z.object({
      locationId: place,
      date,
      reason: z.string().trim().max(120).nullish(),
    }),
    handler: guarded(OWNER, ({ locationId, date, reason }, ctx) => addClosure(ctx, locationId, date, reason ?? '')),
  }),
  removeClosure: defineAction({
    accept: 'form',
    input: z.object({ locationId: place, date }),
    handler: guarded(OWNER, ({ locationId, date }, ctx) => removeClosure(ctx, locationId, date)),
  }),
};

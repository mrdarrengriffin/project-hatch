import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { AppError } from '~/server/errors';
import { parseHours, WEEKDAYS, type HoursRange } from './hours';
import { addClosure, moveLocation, removeClosure, saveHours, saveLocation, setLocationActive } from './locations';

const id = z.string().min(1);
const OWNER = can('owner');
const day = z.string().max(120).nullish();

/** Settings, Locations (the owner's): where you trade, its opening hours and days you're closed. */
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
  /** One line per weekday: "11:00-14:00, 17:00-21:00", blank for closed. */
  saveHours: defineAction({
    accept: 'form',
    input: z.object({ locationId: id, day1: day, day2: day, day3: day, day4: day, day5: day, day6: day, day7: day }),
    handler: guarded(OWNER, async (input, ctx) => {
      const week: HoursRange[][] = [];
      for (let i = 1; i <= 7; i++) {
        const parsed = parseHours(input[`day${i}` as `day${1 | 2 | 3 | 4 | 5 | 6 | 7}`] ?? '');
        if ('error' in parsed) throw new AppError(`${WEEKDAYS[i - 1]}: ${parsed.error}`);
        week.push(parsed.ranges);
      }
      await saveHours(ctx, input.locationId, week);
    }),
  }),
  addClosure: defineAction({
    accept: 'form',
    input: z.object({
      locationId: id,
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.'),
      reason: z.string().trim().max(120).nullish(),
    }),
    handler: guarded(OWNER, ({ locationId, date, reason }, ctx) => addClosure(ctx, locationId, date, reason ?? '')),
  }),
  removeClosure: defineAction({
    accept: 'form',
    input: z.object({ id }),
    handler: guarded(OWNER, ({ id }, ctx) => removeClosure(ctx, id)),
  }),
};

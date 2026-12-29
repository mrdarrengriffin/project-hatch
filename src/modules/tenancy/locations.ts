import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { locationClosures, locationHours, locations } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { notFound } from '~/server/errors';
import { moveItem } from '~/modules/catalogue/inputs';
import { notifyTruck } from '~/modules/live/notify';
import { insertParts } from '~/server/chunks';
import type { HoursRange, WeekOpening } from './hours';
import { getLocation, listLocations } from './service';

type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];
export type Closure = typeof locationClosures.$inferSelect;

/** The KDS offers active locations when opening, so it's told to reload. */
const announce = (ctx: Ctx) => notifyTruck(ctx.tenantId, { type: 'menu.changed' });

export async function saveLocation(ctx: Ctx, input: { id?: string | null; name: string; address: string; notes: string; bookAhead?: boolean }): Promise<string> {
  // Left alone when the form didn't show it.
  const fields = { name: input.name, address: input.address, notes: input.notes, ...(input.bookAhead === undefined ? {} : { bookAhead: input.bookAhead }) };
  let id = input.id;
  if (id) {
    await getLocation(ctx, id);
    await ctx.db.update(locations).set(fields).where(and(eq(locations.tenantId, ctx.tenantId), eq(locations.id, id)));
  } else {
    const all = await listLocations(ctx);
    const [row] = await ctx.db.insert(locations).values({ tenantId: ctx.tenantId, sort: all.length, ...fields }).returning({ id: locations.id });
    id = row!.id;
  }
  await announce(ctx);
  return id;
}

/** A location you no longer trade at stops being offered; its past shifts and reports keep it. */
export async function setLocationActive(ctx: Ctx, id: string, active: boolean) {
  await getLocation(ctx, id);
  await ctx.db.update(locations).set({ active }).where(and(eq(locations.tenantId, ctx.tenantId), eq(locations.id, id)));
  await announce(ctx);
}

export async function moveLocation(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const order = moveItem((await listLocations(ctx)).map((l) => l.id), id, direction);
  if (!order) return;
  await ctx.db.batch(order.map((lid, i) => ctx.db.update(locations).set({ sort: i }).where(eq(locations.id, lid))) as unknown as Batch);
  await announce(ctx);
}

/** Every location's hours: location id → weekday (1 = Monday) → ranges. */
export async function listHours(ctx: Ctx): Promise<Map<string, Map<number, HoursRange[]>>> {
  const rows = await ctx.db.select().from(locationHours).where(eq(locationHours.tenantId, ctx.tenantId)).orderBy(asc(locationHours.opens));
  const out = new Map<string, Map<number, HoursRange[]>>();
  for (const r of rows) {
    const days = out.get(r.locationId) ?? new Map<number, HoursRange[]>();
    days.set(r.weekday, [...(days.get(r.weekday) ?? []), { opens: r.opens, closes: r.closes }]);
    out.set(r.locationId, days);
  }
  return out;
}

/** Replace the week at the places in use. An archived place keeps its hours, for if it comes back. */
export async function saveWeek(ctx: Ctx, week: readonly WeekOpening[]) {
  const places = (await listLocations(ctx, { activeOnly: true })).map((l) => l.id);
  if (week.some((o) => !places.includes(o.locationId))) throw notFound('Location');
  if (!places.length) return;
  await ctx.db.batch([
    ctx.db.delete(locationHours).where(and(eq(locationHours.tenantId, ctx.tenantId), inArray(locationHours.locationId, places))),
    // In parts: a full week passes D1's limit of values in one statement.
    ...insertParts(week.map((o) => ({ tenantId: ctx.tenantId, locationId: o.locationId, weekday: o.weekday, opens: o.opens, closes: o.closes }))).map((part) => ctx.db.insert(locationHours).values(part)),
  ] as unknown as Batch);
  await announce(ctx);
}

/** Closures from `fromDate` (YYYY-MM-DD) on, soonest first. */
export async function listClosures(ctx: Ctx, fromDate: string): Promise<Closure[]> {
  return ctx.db
    .select()
    .from(locationClosures)
    .where(and(eq(locationClosures.tenantId, ctx.tenantId), gte(locationClosures.date, fromDate)))
    .orderBy(asc(locationClosures.date));
}

/** Closed on a date, at one place or (null) everywhere in use. Adding the same day again changes its reason. */
export async function addClosure(ctx: Ctx, locationId: string | null, date: string, reason: string) {
  const places = locationId ? [(await getLocation(ctx, locationId)).id] : (await listLocations(ctx, { activeOnly: true })).map((l) => l.id);
  if (!places.length) return;
  await ctx.db.batch([
    ctx.db.delete(locationClosures).where(and(eq(locationClosures.tenantId, ctx.tenantId), eq(locationClosures.date, date), inArray(locationClosures.locationId, places))),
    ...insertParts(places.map((id) => ({ tenantId: ctx.tenantId, locationId: id, date, reason }))).map((part) => ctx.db.insert(locationClosures).values(part)),
  ] as unknown as Batch);
  await announce(ctx);
}

/** Open again on a date: at one place, or (null) everywhere. */
export async function removeClosure(ctx: Ctx, locationId: string | null, date: string) {
  await ctx.db
    .delete(locationClosures)
    .where(and(eq(locationClosures.tenantId, ctx.tenantId), eq(locationClosures.date, date), ...(locationId ? [eq(locationClosures.locationId, locationId)] : [])));
  await announce(ctx);
}

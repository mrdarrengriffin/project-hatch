import { and, asc, eq, gte } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { locationClosures, locationHours, locations } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { notFound } from '~/server/errors';
import { moveItem } from '~/modules/catalogue/inputs';
import { notifyTruck } from '~/modules/live/notify';
import type { HoursRange } from './hours';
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

/** Replace a location's week: `week[0]` is Monday. */
export async function saveHours(ctx: Ctx, locationId: string, week: HoursRange[][]) {
  await getLocation(ctx, locationId);
  const rows = week.flatMap((ranges, i) => ranges.map((r) => ({ tenantId: ctx.tenantId, locationId, weekday: i + 1, opens: r.opens, closes: r.closes })));
  await ctx.db.batch([
    ctx.db.delete(locationHours).where(and(eq(locationHours.tenantId, ctx.tenantId), eq(locationHours.locationId, locationId))),
    ...(rows.length ? [ctx.db.insert(locationHours).values(rows)] : []),
  ] as unknown as Batch);
}

/** Closures from `fromDate` (YYYY-MM-DD) on, soonest first. */
export async function listClosures(ctx: Ctx, fromDate: string): Promise<Closure[]> {
  return ctx.db
    .select()
    .from(locationClosures)
    .where(and(eq(locationClosures.tenantId, ctx.tenantId), gte(locationClosures.date, fromDate)))
    .orderBy(asc(locationClosures.date));
}

export async function addClosure(ctx: Ctx, locationId: string, date: string, reason: string) {
  await getLocation(ctx, locationId);
  await ctx.db.insert(locationClosures).values({ tenantId: ctx.tenantId, locationId, date, reason });
}

export async function removeClosure(ctx: Ctx, id: string) {
  const [gone] = await ctx.db
    .delete(locationClosures)
    .where(and(eq(locationClosures.tenantId, ctx.tenantId), eq(locationClosures.id, id)))
    .returning({ id: locationClosures.id });
  if (!gone) throw notFound('Closure');
}

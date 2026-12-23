import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { slotBookings, slotChanges } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { SlotPart, SlotState } from './plan';

/** Where slots are counted: one brand at one location. */
export interface SlotPlace {
  brandId: string;
  locationId: string;
}

const NOWHERE: Pick<SlotState, 'used' | 'limits'> = { used: new Map(), limits: new Map() };

/** What's booked in these slots, and what staff changed about them. */
export async function slotUse(ctx: Ctx, place: SlotPlace, starts: readonly number[]): Promise<Pick<SlotState, 'used' | 'limits'>> {
  if (!starts.length) return NOWHERE;
  const from = Math.min(...starts), to = Math.max(...starts);
  const [used, changed] = await Promise.all([
    ctx.db
      .select({ start: slotBookings.startsAt, portions: sql<number>`sum(${slotBookings.portions})` })
      .from(slotBookings)
      .where(and(eq(slotBookings.tenantId, ctx.tenantId), eq(slotBookings.brandId, place.brandId), eq(slotBookings.locationId, place.locationId), gte(slotBookings.startsAt, from), lte(slotBookings.startsAt, to)))
      .groupBy(slotBookings.startsAt),
    ctx.db
      .select({ start: slotChanges.startsAt, limit: slotChanges.slotLimit })
      .from(slotChanges)
      .where(and(eq(slotChanges.tenantId, ctx.tenantId), eq(slotChanges.brandId, place.brandId), eq(slotChanges.locationId, place.locationId), gte(slotChanges.startsAt, from), lte(slotChanges.startsAt, to))),
  ]);
  return { used: new Map(used.map((r) => [r.start, r.portions])), limits: new Map(changed.map((r) => [r.start, r.limit])) };
}

/**
 * Take the space for an order, or return false when any of it has gone since the plan was made. One statement checks
 * every slot and adds every row, so two customers at the same moment can't both have the last space.
 */
export async function bookSlots(ctx: Ctx, place: SlotPlace, orderId: string, parts: readonly SlotPart[], limit: number): Promise<boolean> {
  if (!parts.length) return true;
  const wanted = JSON.stringify(parts.map((p) => ({ id: crypto.randomUUID(), start: p.start, n: p.portions })));
  const here = sql`tenant_id = ${ctx.tenantId} and brand_id = ${place.brandId} and location_id = ${place.locationId}`;
  const added = await ctx.db.all<{ id: string }>(sql`
    insert into slot_bookings (id, tenant_id, brand_id, location_id, order_id, starts_at, portions)
    select json_extract(p.value, '$.id'), ${ctx.tenantId}, ${place.brandId}, ${place.locationId}, ${orderId}, json_extract(p.value, '$.start'), json_extract(p.value, '$.n')
    from json_each(${wanted}) p
    where not exists (
      select 1 from json_each(${wanted}) w
      where json_extract(w.value, '$.n')
        + coalesce((select sum(portions) from slot_bookings where ${here} and starts_at = json_extract(w.value, '$.start')), 0)
        > coalesce((select slot_limit from slot_changes where ${here} and starts_at = json_extract(w.value, '$.start')), ${limit})
    )
    returning id`);
  return added.length === parts.length;
}

/** Record a kiosk order's food. Never refused, so it may take a slot over its limit. */
export async function bookWalkUp(ctx: Ctx, place: SlotPlace, orderId: string, parts: readonly SlotPart[]): Promise<void> {
  if (!parts.length) return;
  await ctx.db.insert(slotBookings).values(parts.map((p) => ({ tenantId: ctx.tenantId, ...place, orderId, startsAt: p.start, portions: p.portions })));
}

/** Give an order's space back. */
export async function releaseSlots(ctx: Ctx, orderId: string): Promise<void> {
  await ctx.db.delete(slotBookings).where(and(eq(slotBookings.tenantId, ctx.tenantId), eq(slotBookings.orderId, orderId)));
}

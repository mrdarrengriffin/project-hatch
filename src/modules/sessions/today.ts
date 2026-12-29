import { and, asc, eq, inArray } from 'drizzle-orm';
import { sessionEvents, tradingSessions } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { listLocations } from '~/modules/tenancy/service';
import { listClosures, listHours } from '~/modules/tenancy/locations';
import { openingsOn } from '~/modules/slots/openings';
import { dayBar, type DayBar, type PlannedOpening } from './day-bar';

/** The day's planned openings, wherever they are, and its bar (#71): what Today draws. `date` is the business day. */
export async function todayBar(ctx: Ctx, brandId: string, date: string, now = Date.now()): Promise<{ planned: PlannedOpening[]; bar: DayBar | null }> {
  const [locations, hours, closures, sessions] = await Promise.all([
    listLocations(ctx, { activeOnly: true }),
    listHours(ctx),
    listClosures(ctx, date),
    ctx.db
      .select()
      .from(tradingSessions)
      .where(and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.brandId, brandId), eq(tradingSessions.businessDate, date)))
      .orderBy(asc(tradingSessions.openedAt)),
  ]);
  const planned = locations
    .filter((l) => !closures.some((c) => c.locationId === l.id && c.date === date))
    .flatMap((l) => openingsOn(date, hours.get(l.id) ?? new Map()).map((o) => ({ from: o.opens, to: o.closes, locationId: l.id, place: l.name })));
  // A day's shifts are few; the cap keeps it one statement.
  const ids = sessions.slice(-50).map((s) => s.id);
  const events = ids.length ? await ctx.db.select().from(sessionEvents).where(and(eq(sessionEvents.tenantId, ctx.tenantId), inArray(sessionEvents.sessionId, ids))) : [];
  const shifts = sessions.map((s) => ({
    opened: s.openedAt.getTime(),
    closed: s.closedAt?.getTime() ?? null,
    pausedUntil: s.pausedUntil?.getTime() ?? null,
    events: events.filter((e) => e.sessionId === s.id).map((e) => ({ kind: e.kind, at: e.at.getTime() })),
  }));
  return { planned, bar: dayBar(planned, shifts, now) };
}

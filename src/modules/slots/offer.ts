import { and, eq, inArray, ne } from 'drizzle-orm';
import { items } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { businessDate } from '~/server/time';
import { hasFeature } from '~/modules/features/service';
import { lastLocationId, type TradingSession } from '~/modules/sessions/service';
import { getSettings } from '~/modules/settings/service';
import { slotSettings } from '~/modules/settings/groups';
import { listClosures, listHours } from '~/modules/tenancy/locations';
import { listLocations } from '~/modules/tenancy/service';
import { openWithoutHours, placeNow } from './day';
import { openingsOn } from './openings';
import { slotStarts, timesFor, type SlotRules, type SlotState } from './plan';
import { slotUse, type SlotPlace } from './service';
import { noticeMinutes, rulesFrom, type SlotSettings } from './settings';

/** The business has time slots and has switched them on. */
export async function slotsOn(ctx: Ctx): Promise<SlotSettings | null> {
  if (!(await hasFeature(ctx, 'slots'))) return null;
  const settings = await getSettings(ctx, slotSettings);
  return settings.enabled ? settings : null;
}

/** Today's collection times where the truck is, or will be (#58, D85). */
export interface SlotOffer {
  settings: SlotSettings;
  rules: SlotRules;
  /** Null: nowhere to collect from today. */
  place: SlotPlace | null;
  locationName: string | null;
  state: SlotState;
  noticeMs: number;
  /** When it next opens, if nobody has opened yet and it's still to come. */
  opensAt: number | null;
}

const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** The times at one place today: from its hours, or the next few hours when staff opened without any. */
async function timesToday(ctx: Ctx, settings: SlotSettings, brandId: string, session: TradingSession | null, now: number) {
  const today = businessDate(new Date(now)), dates = [dayBefore(today), today];
  const [locations, hours, closures] = await Promise.all([listLocations(ctx, { activeOnly: true }), listHours(ctx), listClosures(ctx, dates[0]!)]);
  const places = locations.map((l) => ({
    locationId: l.id,
    openings: dates
      .filter((date) => !closures.some((c) => c.locationId === l.id && c.date === date))
      .flatMap((date) => openingsOn(date, hours.get(l.id) ?? new Map()).filter((o) => date === today || o.closes > now)),
  }));
  const place = placeNow(places, now, session?.locationId ?? null, session ? null : await lastLocationId(ctx, brandId));
  if (!place) return null;
  const rules = rulesFrom(settings);
  const openings = session && !place.openings.length ? [openWithoutHours(now, rules.lengthMinutes)] : place.openings;
  const starts = [...new Set(openings.flatMap((o) => slotStarts(o, rules.lengthMinutes)))].sort((a, b) => a - b);
  return { place: { brandId, locationId: place.locationId }, name: locations.find((l) => l.id === place.locationId)?.name ?? null, openings, starts };
}

/** What a phone customer can have. `from` is a later start than the notice, e.g. while the kitchen has gone quiet. */
export async function slotOffer(ctx: Ctx, settings: SlotSettings, brandId: string, session: TradingSession | null, from = 0, now = Date.now()): Promise<SlotOffer> {
  const day = await timesToday(ctx, settings, brandId, session, now);
  const noticeMs = noticeMinutes(settings) * 60_000;
  const use = day ? await slotUse(ctx, day.place, day.starts) : { used: new Map(), limits: new Map() };
  const next = day?.openings.map((o) => o.opens).filter((t) => t > now);
  return {
    settings,
    rules: rulesFrom(settings),
    place: day?.place ?? null,
    locationName: day?.name ?? null,
    state: { starts: day?.starts ?? [], ...use, earliest: Math.max(now + noticeMs, from) },
    noticeMs,
    opensAt: !session && next?.length && !day!.openings.some((o) => o.opens <= now && o.closes > now) ? Math.min(...next) : null,
  };
}

/** Times that still have room for one dish. */
export const timesLeft = (o: SlotOffer) => timesFor(o.rules, o.state, 1);

/** The slots at a place now, for a kiosk order. */
export async function placeState(ctx: Ctx, settings: SlotSettings, brandId: string, session: TradingSession, now = Date.now()): Promise<{ place: SlotPlace; state: SlotState } | null> {
  const day = await timesToday(ctx, settings, brandId, session, now);
  return day && { place: day.place, state: { starts: day.starts, ...(await slotUse(ctx, day.place, day.starts)), earliest: now } };
}

/** Dishes that aren't one portion, for the phone to work out its order's size. */
export async function unusualPortions(ctx: Ctx): Promise<Record<string, number>> {
  const rows = await ctx.db.select({ id: items.id, portions: items.portions }).from(items).where(and(eq(items.tenantId, ctx.tenantId), ne(items.portions, 1)));
  return Object.fromEntries(rows.map((r) => [r.id, r.portions]));
}

/** How much food an order is, from its dishes as they're set now. */
export async function portionsIn(ctx: Ctx, lines: readonly { itemId: string; quantity: number }[]): Promise<number> {
  const ids = [...new Set(lines.map((l) => l.itemId))];
  if (!ids.length) return 0;
  const rows = await ctx.db.select({ id: items.id, portions: items.portions }).from(items).where(and(eq(items.tenantId, ctx.tenantId), inArray(items.id, ids)));
  const by = new Map(rows.map((r) => [r.id, r.portions]));
  return lines.reduce((n, l) => n + (by.get(l.itemId) ?? 1) * l.quantity, 0);
}

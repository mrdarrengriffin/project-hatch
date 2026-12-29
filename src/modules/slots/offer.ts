import { and, eq, inArray, ne } from 'drizzle-orm';
import { items } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { businessDate } from '~/server/time';
import { dayStartsAt, getSettings } from '~/modules/settings/service';
import { hasFeature } from '~/modules/features/service';
import { lastLocationId, type TradingSession } from '~/modules/sessions/service';
import { slotSettings } from '~/modules/settings/groups';
import { listClosures, listHours } from '~/modules/tenancy/locations';
import { listLocations } from '~/modules/tenancy/service';
import { bookable, openWithoutHours, overlaps, placeNow } from './day';
import { openingsOn, type Opening } from './openings';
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

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayBefore = (date: string) => addDays(date, -1);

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
  const starts = startsIn(openings, rules);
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

/** A later day customers can order for (#58): one for each place the truck will be, so a day can have two. */
export interface LaterDay {
  date: string;
  place: SlotPlace;
  locationName: string;
  state: SlotState;
}

/** The later days on offer, soonest first: none unless the owner allows them and staff haven't stopped them. */
export async function laterDays(ctx: Ctx, settings: SlotSettings, brandId: string, now = Date.now()): Promise<LaterDay[]> {
  const ahead = Number(settings.daysAhead);
  if (!ahead || settings.laterStopped) return [];
  const today = businessDate(new Date(now)), dates = Array.from({ length: ahead }, (_, i) => addDays(today, i + 1));
  const [locations, hours, closures] = await Promise.all([listLocations(ctx, { activeOnly: true }), listHours(ctx), listClosures(ctx, today)]);
  const open = locations.filter((l) => l.bookAhead);
  const rules = rulesFrom(settings);
  const days = dates.flatMap((date) =>
    bookable(open.map((l) => ({ locationId: l.id, openings: closures.some((c) => c.locationId === l.id && c.date === date) ? [] : openingsOn(date, hours.get(l.id) ?? new Map()) })))
      .map((p) => ({ date, locationId: p.locationId, starts: startsIn(p.openings, rules) }))
      .filter((d) => d.starts.length)
      .sort((a, b) => a.starts[0]! - b.starts[0]!),
  );
  // One read for each place, however many days.
  const use = new Map(await Promise.all([...new Set(days.map((d) => d.locationId))].map(async (locationId) => [locationId, await slotUse(ctx, { brandId, locationId }, days.filter((d) => d.locationId === locationId).flatMap((d) => d.starts))] as const)));
  const only = (all: ReadonlyMap<number, number> | undefined, starts: readonly number[]) => new Map([...(all ?? [])].filter(([s]) => starts.includes(s)));
  const earliest = now + noticeMinutes(settings) * 60_000;
  return days.map((d) => ({
    date: d.date,
    place: { brandId, locationId: d.locationId },
    locationName: open.find((l) => l.id === d.locationId)!.name,
    state: { starts: d.starts, used: only(use.get(d.locationId)?.used, d.starts), limits: only(use.get(d.locationId)?.limits, d.starts), earliest },
  }));
}

/** Two locations open at once in the coming week, so neither's times are offered ahead: for Settings to say. */
export async function hoursClash(ctx: Ctx, now = Date.now()): Promise<{ day: string; places: [string, string] } | null> {
  const today = businessDate(new Date(now));
  const [locations, hours] = await Promise.all([listLocations(ctx, { activeOnly: true }), listHours(ctx)]);
  const open = locations.filter((l) => l.bookAhead);
  for (let i = 1; i <= 7; i++) {
    const date = addDays(today, i), week = open.map((l) => ({ name: l.name, openings: openingsOn(date, hours.get(l.id) ?? new Map()) }));
    for (const [n, a] of week.entries())
      for (const b of week.slice(n + 1))
        if (a.openings.some((x) => b.openings.some((y) => overlaps(x, y)))) return { day: new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(Date.parse(`${date}T12:00:00Z`)), places: [a.name, b.name] };
  }
  return null;
}

const startsIn = (openings: readonly Opening[], rules: SlotRules) => [...new Set(openings.flatMap((o) => slotStarts(o, rules.lengthMinutes)))].sort((a, b) => a - b);

/**
 * One location's times on one trading day, for staff: whatever customers are offered now. `openings` is empty when it's
 * closed that day.
 */
export async function dayAt(ctx: Ctx, settings: SlotSettings, place: SlotPlace, date: string, now = Date.now()): Promise<{ openings: Opening[]; state: SlotState }> {
  const before = dayBefore(date);
  const [locations, hours, closures, startsAt] = await Promise.all([listLocations(ctx, { activeOnly: true }), listHours(ctx), listClosures(ctx, before), dayStartsAt(ctx)]);
  const there = locations.some((l) => l.id === place.locationId);
  const openings = !there ? [] : [before, date].filter((d) => !closures.some((c) => c.locationId === place.locationId && c.date === d)).flatMap((d) => openingsOn(d, hours.get(place.locationId) ?? new Map()));
  const starts = startsIn(openings, rulesFrom(settings)).filter((s) => businessDate(new Date(s), startsAt) === date);
  return { openings, state: { starts, ...(await slotUse(ctx, place, starts)), earliest: now } };
}

/** Times that still have room for one dish. */
export const timesLeft = (o: Pick<SlotOffer, 'rules' | 'state'>) => timesFor(o.rules, o.state, 1);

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

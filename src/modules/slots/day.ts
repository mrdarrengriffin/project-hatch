import type { Opening } from './openings';

/** Which location's times are offered today (#58), with no database. */

export interface PlaceToday {
  locationId: string;
  /** Today's openings, and any from yesterday still going past midnight. Closed days have none. */
  openings: readonly Opening[];
}

const HOUR = 3_600_000;
export const overlaps = (a: Opening, b: Opening) => a.opens < b.closes && b.opens < a.closes;

/**
 * Where the truck is, or will next be. While it's trading, where staff opened; otherwise the location that opens next.
 * It can't be in two places, so when two locations' hours overlap the one it last traded at counts, or none does.
 */
export function placeNow(places: readonly PlaceToday[], now: number, trading: string | null, last: string | null): PlaceToday | null {
  if (trading) return places.find((p) => p.locationId === trading) ?? { locationId: trading, openings: [] };
  const coming = places.flatMap((p) => p.openings.filter((o) => o.closes > now).map((o) => ({ p, o }))).sort((a, b) => a.o.opens - b.o.opens);
  const next = coming[0];
  if (!next) return null;
  const clash = coming.filter((c) => c.p.locationId === next.p.locationId || overlaps(c.o, next.o)).map((c) => c.p);
  if (clash.every((p) => p.locationId === next.p.locationId)) return next.p;
  return clash.find((p) => p.locationId === last) ?? null;
}

/**
 * The openings that can be booked on a later day (#58). The truck can't be in two places, so where two locations' hours
 * overlap neither is offered, until the owner puts it right (Settings says so).
 */
export function bookable(places: readonly PlaceToday[]): PlaceToday[] {
  const clear = (p: PlaceToday, o: Opening) => !places.some((q) => q.locationId !== p.locationId && q.openings.some((x) => overlaps(o, x)));
  return places.map((p) => ({ ...p, openings: p.openings.filter((o) => clear(p, o)) })).filter((p) => p.openings.length);
}

/**
 * Staff opened somewhere with no hours set today (a one-off event, or hours never filled in): the next three hours, on
 * the clock, so customers aren't told it's full when the truck is plainly open.
 */
export function openWithoutHours(now: number, lengthMinutes: number): Opening {
  const slot = lengthMinutes * 60_000;
  return { opens: Math.floor(now / slot) * slot - slot, closes: now + 3 * HOUR };
}

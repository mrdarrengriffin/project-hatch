import type { HoursRange } from '~/modules/tenancy/hours';
import { fromLondonInput } from '~/server/time';

export interface Opening {
  opens: number;
  closes: number;
}

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** 1 = Monday, as opening hours are stored. */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/**
 * A location's openings on a London date (YYYY-MM-DD), in UTC milliseconds. Hours that run past midnight belong to the
 * day they started.
 */
export function openingsOn(date: string, week: ReadonlyMap<number, readonly HoursRange[]>): Opening[] {
  return (week.get(weekdayOf(date)) ?? []).flatMap((r) => {
    const opens = fromLondonInput(`${date}T${r.opens}`);
    const closes = fromLondonInput(`${r.closes <= r.opens ? nextDay(date) : date}T${r.closes}`);
    return opens === null || closes === null || closes <= opens ? [] : [{ opens, closes }];
  });
}

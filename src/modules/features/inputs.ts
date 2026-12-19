import { businessDate, fromLondonInput } from '~/server/time';
import { FEATURE_IDS, FEATURES, isFeatureId, type FeatureId } from './catalogue';
import type { Grant } from './rules';

/**
 * The Console's features form (D58): `feature:<id>` is a checkbox, `until:<id>` an optional date (YYYY-MM-DD) it is
 * given until, inclusive, London time.
 */
export function grantsFromForm(form: FormData, now = new Date()): { grants: Grant[] } | { problem: string } {
  const grants: Grant[] = [];
  for (const id of FEATURE_IDS) {
    if (form.get(`feature:${id}`) !== 'on') continue;
    const date = String(form.get(`until:${id}`) ?? '').trim();
    if (!date) {
      grants.push({ feature: id, until: null });
      continue;
    }
    const lastMinute = fromLondonInput(`${date}T23:59`);
    if (lastMinute === null) return { problem: `${FEATURES[id].name}: that isn't a date.` };
    // The end of that day in London.
    const until = new Date(lastMinute + 60_000);
    if (until <= now) return { problem: `${FEATURES[id].name}: that date has passed.` };
    grants.push({ feature: id, until });
  }
  return { grants };
}

/** The last day a grant lasts, as a date field shows it (YYYY-MM-DD). */
export function untilInput(until: Date | null): string {
  return until ? businessDate(new Date(until.getTime() - 1)) : '';
}

/** The features new businesses start with, from the Console's form: the ticked `feature:<id>` boxes. */
export function startingFeaturesFromForm(form: FormData): FeatureId[] {
  return FEATURE_IDS.filter((id) => form.get(`feature:${id}`) === 'on');
}

/** Saved starting features, keeping only ones Hatch still has. */
export function cleanStartingFeatures(saved: unknown): FeatureId[] {
  return Array.isArray(saved) ? FEATURE_IDS.filter((id) => saved.some((s) => s === id && isFeatureId(s))) : [];
}

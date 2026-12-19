import { isFeatureId, type FeatureId } from './catalogue';

export interface Grant {
  feature: string;
  until: Date | null;
}

/** The features a business has now: given, still a known feature, and not past its end date. */
export function activeFeatures(grants: Grant[], now = new Date()): Set<FeatureId> {
  const out = new Set<FeatureId>();
  for (const g of grants) if (isFeatureId(g.feature) && (!g.until || g.until > now)) out.add(g.feature);
  return out;
}

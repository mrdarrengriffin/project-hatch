import type { Lang } from './words';

/** The languages a kiosk offers, English first, from its settings (the "languages" feature decides whether at all). */
export function offeredLanguages(s: { offerPolish: boolean; offerSpanish: boolean; offerFrench: boolean }, hasFeature: boolean): Lang[] {
  if (!hasFeature) return ['en'];
  return ['en', ...(s.offerPolish ? ['pl' as const] : []), ...(s.offerSpanish ? ['es' as const] : []), ...(s.offerFrench ? ['fr' as const] : [])];
}

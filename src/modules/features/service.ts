import { eq } from 'drizzle-orm';
import { businessFeatures } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import type { Tenant } from '~/modules/tenancy/service';
import type { FeatureId } from './catalogue';
import { activeFeatures, type Grant } from './rules';

// One read per request: keyed by the request's tenant object, which every Ctx made in that request shares.
const loaded = new WeakMap<Tenant, Promise<Set<FeatureId>>>();

/** The optional features the current business has (D58). */
export function features(ctx: Ctx): Promise<Set<FeatureId>> {
  let p = loaded.get(ctx.tenant);
  if (!p) {
    p = grantsFor(ctx.db, ctx.tenantId).then((g) => activeFeatures(g));
    loaded.set(ctx.tenant, p);
  }
  return p;
}

/**
 * Whether the current business has an optional feature. A feature it hasn't got stays out of sight: no menu entry, no
 * fields, and its pages send people back.
 */
export async function hasFeature(ctx: Ctx, id: FeatureId): Promise<boolean> {
  return (await features(ctx)).has(id);
}

// The rest is for the Console (D46), which works across businesses with the database rather than a business's Ctx.

export async function grantsFor(db: Db, tenantId: string): Promise<Grant[]> {
  return db.select({ feature: businessFeatures.feature, until: businessFeatures.until }).from(businessFeatures).where(eq(businessFeatures.tenantId, tenantId));
}

/** Every business's grants, keyed by business. */
export async function allGrants(db: Db): Promise<Map<string, Grant[]>> {
  const rows = await db.select().from(businessFeatures);
  const out = new Map<string, Grant[]>();
  for (const r of rows) out.set(r.tenantId, [...(out.get(r.tenantId) ?? []), { feature: r.feature, until: r.until }]);
  return out;
}

/** Replaces what a business has been given. */
export async function saveGrants(db: Db, tenantId: string, grants: Grant[]): Promise<void> {
  await db.batch([
    db.delete(businessFeatures).where(eq(businessFeatures.tenantId, tenantId)),
    ...(grants.length ? [db.insert(businessFeatures).values(grants.map((g) => ({ tenantId, feature: g.feature, until: g.until })))] : []),
  ]);
}

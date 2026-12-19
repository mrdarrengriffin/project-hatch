import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { aiGenerations, businessAi, platformSettings } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { hasFeature } from '~/modules/features/service';
import type { AiModel } from './catalogue';
import { resolveFeature, type AiDefaults, type BusinessAiState } from './rules';
import type { UsageGroup } from './usage';

const DEFAULTS_KEY = 'ai.defaults';

/**
 * For the app: the model an AI feature should use for the current business, or null when the business doesn't have
 * AI (the `ai` feature, D58) or that feature is off. A feature that gets null stays out of sight.
 */
export async function aiFeature(ctx: Ctx, featureId: string): Promise<AiModel | null> {
  const [given, state, defaults] = await Promise.all([hasFeature(ctx, 'ai'), businessAiState(ctx.db, ctx.tenantId), aiDefaults(ctx.db)]);
  return resolveFeature(given, state, defaults, featureId);
}

// The rest is for the Console (D46), which works across businesses with the database rather than a business's Ctx.

export async function aiDefaults(db: Db): Promise<AiDefaults> {
  const row = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, DEFAULTS_KEY) });
  const value = row?.value;
  return value && typeof value === 'object' ? (value as AiDefaults) : {};
}

export async function saveAiDefaults(db: Db, defaults: AiDefaults): Promise<void> {
  const updatedAt = new Date();
  await db
    .insert(platformSettings)
    .values({ key: DEFAULTS_KEY, value: defaults, updatedAt })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: defaults, updatedAt } });
}

export async function businessAiState(db: Db, tenantId: string): Promise<BusinessAiState | null> {
  const row = await db.query.businessAi.findFirst({ where: eq(businessAi.tenantId, tenantId) });
  return row ? { features: row.features } : null;
}

/** Every business that has a saved AI row, keyed by business. */
export async function allBusinessAi(db: Db): Promise<Map<string, BusinessAiState>> {
  const rows = await db.select().from(businessAi);
  return new Map(rows.map((r) => [r.tenantId, { features: r.features }]));
}

export async function saveBusinessAi(db: Db, tenantId: string, state: BusinessAiState): Promise<void> {
  const updatedAt = new Date();
  await db
    .insert(businessAi)
    .values({ tenantId, ...state, updatedAt })
    .onConflictDoUpdate({ target: businessAi.tenantId, set: { ...state, updatedAt } });
}

/** AI runs between two times, grouped for `summariseUsage()`; one business's when `tenantId` is given. */
export async function aiUsage(db: Db, range: { from: Date; to: Date; tenantId?: string }): Promise<UsageGroup[]> {
  const g = aiGenerations;
  return db
    .select({
      tenantId: g.tenantId,
      feature: g.feature,
      model: g.model,
      status: g.status,
      runs: sql<number>`count(*)`,
      costMicros: sql<number>`coalesce(sum(${g.costMicros}), 0)`,
      unpriced: sql<number>`sum(case when ${g.costMicros} is null and ${g.logIds} != '[]' then 1 else 0 end)`,
    })
    .from(g)
    .where(and(gte(g.createdAt, range.from), lt(g.createdAt, range.to), range.tenantId ? eq(g.tenantId, range.tenantId) : undefined))
    .groupBy(g.tenantId, g.feature, g.model, g.status);
}

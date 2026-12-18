import { eq } from 'drizzle-orm';
import { businessAi, platformSettings } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import type { AiModel } from './catalogue';
import { resolveFeature, type AiDefaults, type BusinessAiState } from './rules';

const DEFAULTS_KEY = 'ai.defaults';

/**
 * For the app: the model an AI feature should use for the current business, or null when the business doesn't have
 * AI or that feature is off. A feature that gets null stays out of sight.
 */
export async function aiFeature(ctx: Ctx, featureId: string): Promise<AiModel | null> {
  const [state, defaults] = await Promise.all([businessAiState(ctx.db, ctx.tenantId), aiDefaults(ctx.db)]);
  return resolveFeature(state, defaults, featureId);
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
  return row ? { enabled: row.enabled, features: row.features } : null;
}

/** Every business that has a saved AI row, keyed by business. */
export async function allBusinessAi(db: Db): Promise<Map<string, BusinessAiState>> {
  const rows = await db.select().from(businessAi);
  return new Map(rows.map((r) => [r.tenantId, { enabled: r.enabled, features: r.features }]));
}

export async function saveBusinessAi(db: Db, tenantId: string, state: BusinessAiState): Promise<void> {
  const updatedAt = new Date();
  await db
    .insert(businessAi)
    .values({ tenantId, ...state, updatedAt })
    .onConflictDoUpdate({ target: businessAi.tenantId, set: { ...state, updatedAt } });
}

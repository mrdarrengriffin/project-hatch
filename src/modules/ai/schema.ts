import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { bool, tenantId } from '../../db/columns';
import { tenants } from '../tenancy/schema';

/**
 * Settings that belong to the platform, not a business (D46: no `tenant_id`). One row per key, value as JSON; each
 * key's shape is checked by the module that owns it (e.g. `ai.defaults` in the ai module).
 */
export const platformSettings = sqliteTable('platform_settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Per feature: on or off, and a model that overrides the platform default (null: use the default). */
export type BusinessAiFeatures = Record<string, { on: boolean; model: string | null }>;

/**
 * A business's AI add-on (issue #11, #12), set only in the Console. No row: AI is off. A feature with no entry is on
 * whenever AI is, on the platform default model.
 */
export const businessAi = sqliteTable('business_ai', {
  tenantId: tenantId()
    .primaryKey()
    .references(() => tenants.id),
  enabled: bool('enabled', false),
  features: text('features', { mode: 'json' }).$type<BusinessAiFeatures>().notNull().default({}),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

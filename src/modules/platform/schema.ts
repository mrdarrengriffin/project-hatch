import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Settings that belong to the platform, not a business (D46: no `tenant_id`). One row per key, value as JSON; each
 * key's shape is checked by the module that owns it (`ai.defaults` in the ai module, the notice and new-business
 * defaults here).
 */
export const platformSettings = sqliteTable('platform_settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { tenantId } from '../../db/columns';
import { tenants } from '../tenancy/schema';

export type SettingsScope = 'account' | 'brand' | 'location' | 'device';

/**
 * Typed settings, layered account → brand → location → device (D26). Each row holds only the fields that
 * scope overrides; groups and their Zod schemas live in `groups.ts`.
 */
export const settings = sqliteTable(
  'settings',
  {
    tenantId: tenantId().references(() => tenants.id),
    scope: text('scope').$type<SettingsScope>().notNull(),
    /** The tenant, brand, location or device id. */
    scopeId: text('scope_id').notNull(),
    group: text('group').notNull(),
    values: text('values', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    updatedBy: text('updated_by'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.scope, t.scopeId, t.group] })],
);

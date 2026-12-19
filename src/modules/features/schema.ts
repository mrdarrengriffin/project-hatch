import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt, tenantId } from '../../db/columns';
import { tenants } from '../tenancy/schema';

/**
 * An optional feature a business has been given in the Console (issue #5, D58). No row: it doesn't have it. `until`
 * ends it by itself (a one-off grant); null means until taken away.
 */
export const businessFeatures = sqliteTable(
  'business_features',
  {
    tenantId: tenantId().references(() => tenants.id),
    feature: text('feature').notNull(),
    until: integer('until', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.feature] })],
);

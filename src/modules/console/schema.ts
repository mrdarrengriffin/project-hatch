import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createdAt, id, timestamp } from '../../db/columns';
import { users } from '../staff/schema';
import { tenants } from '../tenancy/schema';

/**
 * Support access (issue #12, D46): a platform user opening a business's admin from the Console. The row is made in the
 * Console with a one-time token; the business's address swaps the token for a session and starts the visit. Platform
 * data: only the Console reads it, never the business.
 */
export const supportVisits = sqliteTable(
  'support_visits',
  {
    id: id(),
    /** The business visited. */
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    /** The platform user. */
    userId: text('user_id').notNull().references(() => users.id),
    /** SHA-256 of the one-time token, base64url; cleared once used. */
    tokenHash: text('token_hash'),
    tokenExpiresAt: timestamp('token_expires_at').notNull(),
    startedAt: timestamp('started_at'),
    endedAt: timestamp('ended_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('support_visits_token_idx').on(t.tokenHash), index('support_visits_tenant_idx').on(t.tenantId, t.createdAt)],
);

/** Each change made during a support visit: what was sent (a form or action), never what was typed. */
export const supportChanges = sqliteTable(
  'support_changes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    visitId: text('visit_id').notNull().references(() => supportVisits.id),
    /** Action name (`menu.saveItem`) or page path for a plain form post. */
    what: text('what').notNull(),
    at: createdAt(),
  },
  (t) => [index('support_changes_visit_idx').on(t.visitId)],
);

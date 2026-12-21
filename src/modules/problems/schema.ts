import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt } from '../../db/columns';
import { tenants } from '../tenancy/schema';

/**
 * Something that went wrong without stopping anyone (issue #12): a failed card provider refresh, a print job that couldn't be
 * queued, a request that crashed. The Console's health board reads these; the business never sees them (D46).
 */
export const problems = sqliteTable(
  'problems',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Null when the business isn't known yet (a provider webhook with a bad signature). */
    tenantId: text('tenant_id').references(() => tenants.id),
    source: text('source').$type<ProblemSource>().notNull(),
    message: text('message').notNull(),
    /** The error's own message, if there was one. */
    detail: text('detail').notNull().default(''),
    /** The request or job it happened in (#41): its log lines share this id. */
    requestId: text('request_id'),
    at: createdAt(),
  },
  (t) => [index('problems_tenant_idx').on(t.tenantId, t.at), index('problems_at_idx').on(t.at)],
);

/** `square`: problems logged before card providers (D49); new ones are `payments`. */
export type ProblemSource = 'square' | 'payments' | 'printing' | 'stock' | 'live' | 'cron' | 'error';

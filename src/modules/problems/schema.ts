import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt, timestamp } from '../../db/columns';
import type { ProblemLevel } from './rules';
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
    /** `fault` (Hatch failed) or `notice` (expected and handled); only faults count on the health board (#41). */
    level: text('level').$type<ProblemLevel>().notNull().default('fault'),
    /** The message without the parts that change each time: repeats share it, and are listed once (#41). */
    kind: text('kind').notNull().default(''),
    /** When someone in the Console marked it dealt with; it then leaves the lists until it happens again. */
    dealtWithAt: timestamp('dealt_with_at'),
    dealtWithBy: text('dealt_with_by'),
    at: createdAt(),
  },
  (t) => [index('problems_tenant_idx').on(t.tenantId, t.at), index('problems_at_idx').on(t.at)],
);

/** `square`: problems logged before card providers (D49); new ones are `payments`. */
export type ProblemSource = 'square' | 'payments' | 'printing' | 'stock' | 'live' | 'cron' | 'error';

import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt } from '../../db/columns';
import type { LogArea, LogLevel } from './rules';

/**
 * The log lines Hatch keeps for the Console (#41, D66): warnings and errors, and everything while a business has
 * detailed logging on. Capped by age and count (`rules.ts`); the full log is Cloudflare's Workers Logs. Not tied to
 * `tenants` by a foreign key, so a removed business's lines don't block anything and age out on their own.
 */
export const logs = sqliteTable(
  'logs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Null for lines that belong to no business (the Console, a webhook before its business is known). */
    tenantId: text('tenant_id'),
    level: text('level').$type<LogLevel>().notNull(),
    area: text('area').$type<LogArea>().notNull(),
    message: text('message').notNull(),
    /** Redacted JSON: what the code passed, plus the error if there was one. */
    context: text('context'),
    requestId: text('request_id'),
    /** e.g. `GET /kiosk`, or a job's name. */
    source: text('source').notNull().default(''),
    /** Who or what was acting: a user's id and role, or a device. Never a name or email. */
    actor: text('actor'),
    at: createdAt(),
  },
  (t) => [index('logs_tenant_idx').on(t.tenantId, t.at), index('logs_at_idx').on(t.at), index('logs_request_idx').on(t.requestId)],
);

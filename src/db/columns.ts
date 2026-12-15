import { sql } from 'drizzle-orm';
import { integer, text } from 'drizzle-orm/sqlite-core';

/** Column helpers shared by every module's schema. Relative imports only: drizzle-kit loads these. */
export const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
export const tenantId = () => text('tenant_id').notNull();
export const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch('subsec') * 1000)`);
export const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });
export const bool = (name: string, fallback: boolean) => integer(name, { mode: 'boolean' }).notNull().default(fallback);
export const sort = () => integer('sort').notNull().default(0);

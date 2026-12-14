import { env } from 'cloudflare:workers';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from '../db/schema';

// Explicit type: `Env` is inferred from cloudflare.config.ts, which imports the Worker entry,
// so inferred return types here would make a type cycle.
export type Db = DrizzleD1Database<typeof schema>;

export function getDb(): Db {
  return drizzle(env.DB, { schema });
}

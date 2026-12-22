import { readFileSync } from 'node:fs';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '~/db/schema';
import type { Db } from '~/server/db';
import type { Ctx } from '~/server/context';
import { env } from './cloudflare-workers';

/**
 * A real local D1 for service tests (D69): Miniflare, every migration, then the demo seed (the business `t_demo`, with
 * its menu and logins). One per test file; call `stop` after.
 */
export async function startTestDb(): Promise<{ db: Db; ctxFor: (tenantId: string) => Promise<Ctx>; stop: () => Promise<void> }> {
  const mf = new Miniflare(
    convertV4MiniflareOptions({ modules: true, compatibilityDate: '2026-12-01', script: 'export default { fetch() { return new Response(null) } }', d1Databases: ['DB'] }),
  );
  const d1 = await mf.getD1Database('DB');
  const journal = JSON.parse(readFileSync('migrations/meta/_journal.json', 'utf8')) as { entries: { tag: string }[] };
  for (const { tag } of journal.entries) await run(d1, readFileSync(`migrations/${tag}.sql`, 'utf8').split('--> statement-breakpoint'));
  for (const file of ['0001_demo.sql', '0002_console.sql', '0003_phone.sql', '0004_no_ready_step.sql']) {
    // Comment lines out, then one statement per `;` at a line's end (the seed files' own layout).
    const text = readFileSync(`scripts/seed/${file}`, 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    await run(d1, text.split(/;\s*$/m));
  }
  env.DB = d1;
  const db = drizzle(d1 as never, { schema }) as unknown as Db;
  return {
    db,
    ctxFor: async (tenantId) => {
      const tenant = await db.query.tenants.findFirst({ where: (t, { eq }) => eq(t.id, tenantId) });
      if (!tenant) throw new Error(`No business ${tenantId} in the seed`);
      return { db, tenantId, tenant, user: null, device: null };
    },
    stop: () => mf.dispose(),
  };
}

async function run(d1: Awaited<ReturnType<Miniflare['getD1Database']>>, parts: string[]) {
  const statements = parts.map((s) => s.trim()).filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

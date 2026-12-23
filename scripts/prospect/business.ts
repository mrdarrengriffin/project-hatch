// Makes a prospect's business with the app's own code, on a throwaway database, and hands it back as SQL (build.ts loads
// this through Vite, for `~/` imports).
import { createBusiness } from '~/modules/console/service';
import { startTestDb } from '~/test/d1';
import { env } from '~/test/cloudflare-workers';
import { FEATURE_IDS } from '~/modules/features/catalogue';
import type { Plan } from './plan.ts';

type Row = Record<string, string | number | null>;
const value = (v: string | number | null) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
/** Everything but AI, which costs money. */
const GIVEN = FEATURE_IDS.filter((f) => f !== 'ai');

export async function startDemo(plan: Plan) {
  const t = await startTestDb();
  const d1 = env.DB as { prepare(sql: string): { all<T>(): Promise<{ results: T[] }> }; batch(s: unknown[]): Promise<unknown> };
  const all = async <T = Row>(sql: string) => (await d1.prepare(sql).all<T>()).results;
  const run = (sql: string) => d1.batch(statements(sql).map((s) => d1.prepare(s)));
  const { tenant } = await createBusiness(t.db, { name: plan.name, slug: plan.slug, ownerName: 'Demo', ownerEmail: `demo@${plan.slug}.invalid` } as Parameters<typeof createBusiness>[1]);
  const T = value(tenant.id);

  const tables = (await all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`)).map((r) => r.name);
  const owned: string[] = [];
  for (const name of tables) if ((await all<{ name: string }>(`SELECT name FROM pragma_table_info('${name}')`)).some((c) => c.name === 'tenant_id')) owned.push(name);

  const sql: string[] = [];
  const copy = async (table: string, where: string) => {
    for (const r of await all(`SELECT * FROM "${table}" WHERE ${where}`)) sql.push(`INSERT INTO "${table}" (${Object.keys(r).map((c) => `"${c}"`).join(', ')}) VALUES (${Object.values(r).map(value).join(', ')});`);
  };
  await copy('tenants', `id = ${T}`);
  // No owner is invited: it's shown from the Console (its Open admin button).
  for (const table of ['brands', ...owned.filter((x) => x !== 'brands' && x !== 'invites' && x !== 'business_features')]) await copy(table, `tenant_id = ${T}`);
  sql.push(`UPDATE tenants SET notes = 'A demo made for a prospect from their public menu. Remove it after 30 days unless they say yes.' WHERE id = ${T};`);
  for (const f of GIVEN) sql.push(`INSERT INTO business_features (tenant_id, feature) VALUES (${T}, '${f}');`);
  const set = (group: string, values: object) =>
    sql.push(
      `INSERT INTO settings (tenant_id, scope, scope_id, "group", "values", updated_at) VALUES (${T}, 'account', ${T}, '${group}', '${JSON.stringify(values)}', ${Date.now()}) ON CONFLICT DO UPDATE SET "values" = json_patch("values", '${JSON.stringify(values)}');`,
    );
  set('phone', { enabled: true });
  set('payments', { cashAccepted: true });

  const removal = ['PRAGMA defer_foreign_keys = true;', ...owned.map((x) => `DELETE FROM "${x}" WHERE tenant_id = ${T};`), `DELETE FROM tenants WHERE id = ${T};`];
  return {
    tenantId: tenant.id,
    sql,
    removal,
    /** Applies it all to the throwaway database, counts, removes it, and makes sure nothing is left. */
    async check(made: string, remove: string, dishes: number) {
      await run(remove);
      await run(made);
      const [n] = await all<{ n: number }>(`SELECT count(*) AS n FROM menu_items WHERE tenant_id = ${T}`);
      if (n!.n !== dishes) throw new Error(`${n!.n} of ${dishes} dishes reached the menu.`);
      await run(remove);
      for (const x of owned) if ((await all<{ n: number }>(`SELECT count(*) AS n FROM "${x}" WHERE tenant_id = ${T}`))[0]!.n) throw new Error(`Removing the demo leaves rows in ${x}.`);
    },
    stop: t.stop,
  };
}

/** One statement a line, comments out: how write.ts and this file write them. */
const statements = (sql: string) => sql.split('\n').filter((l) => l.trim() && !l.startsWith('--')).map((l) => l.replace(/;\s*$/, ''));

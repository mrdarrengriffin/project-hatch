import { and, asc, eq, inArray } from 'drizzle-orm';
import { tenants, users } from '~/db/schema';
import type { Db } from '~/server/db';
import type { Tenant } from '~/modules/tenancy/service';

/**
 * The Console (issue #12) works across every business, so its queries take the database, not a business's `Ctx`.
 * Only Console pages call these: they are signed in as a platform user (middleware).
 */
export interface BusinessRow {
  tenant: Tenant;
  owners: { name: string; email: string }[];
}

export async function listBusinesses(db: Db): Promise<BusinessRow[]> {
  const all = await db.select().from(tenants).orderBy(asc(tenants.name));
  if (!all.length) return [];
  const owners = await db
    .select({ tenantId: users.tenantId, name: users.name, email: users.email })
    .from(users)
    .where(and(eq(users.role, 'owner'), inArray(users.tenantId, all.map((t) => t.id))))
    .orderBy(asc(users.name));
  return all.map((tenant) => ({
    tenant,
    owners: owners.filter((o) => o.tenantId === tenant.id).map(({ name, email }) => ({ name, email })),
  }));
}

import { eq } from 'drizzle-orm';
import { tenants } from '~/db/schema';
import type { Db } from '~/server/db';

export type Tenant = typeof tenants.$inferSelect;

/**
 * The tenant slug comes from the first label of the host (`<truck>.<domain>`), never from client input.
 * On a bare `localhost` / IP in development, `devFallback` is used so the app works without hosts entries.
 */
export function tenantSlugFromHost(hostname: string, devFallback: string | null): string | null {
  const host = hostname.toLowerCase();
  const isBareLocal = host === 'localhost' || /^[\d.]+$/.test(host) || host.startsWith('[');
  if (isBareLocal) return devFallback;
  const labels = host.split('.');
  if (labels.length < 2) return devFallback;
  const first = labels[0]!;
  return first === 'www' ? null : first;
}

export async function findTenantBySlug(db: Db, slug: string): Promise<Tenant | null> {
  return (await db.query.tenants.findFirst({ where: eq(tenants.slug, slug) })) ?? null;
}

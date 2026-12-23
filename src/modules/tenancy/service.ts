import { and, asc, eq } from 'drizzle-orm';
import { brands, locations, tenants } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { notFound } from '~/server/errors';

export type Tenant = typeof tenants.$inferSelect;
export type Brand = typeof brands.$inferSelect;
export type Location = typeof locations.$inferSelect;

/**
 * The tenant slug comes from the first label of the host (`<account>.<domain>`), never from client input.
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

export async function listBrands(ctx: Ctx): Promise<Brand[]> {
  return ctx.db.select().from(brands).where(eq(brands.tenantId, ctx.tenantId)).orderBy(asc(brands.sort), asc(brands.name));
}

export async function getBrand(ctx: Ctx, id: string): Promise<Brand> {
  const brand = await ctx.db.query.brands.findFirst({ where: and(eq(brands.tenantId, ctx.tenantId), eq(brands.id, id)) });
  if (!brand) throw notFound('Brand');
  return brand;
}

/**
 * The business's brand. One per business for now (D35): the model keeps brands so several can come back later.
 * Paired kiosks and KDS screens will take it from their device record instead.
 */
export async function currentBrand(ctx: Ctx): Promise<Brand> {
  const brand = (await listBrands(ctx))[0];
  if (!brand) throw notFound('Brand');
  return brand;
}

export async function listLocations(ctx: Ctx, opts: { activeOnly?: boolean } = {}): Promise<Location[]> {
  const where = opts.activeOnly
    ? and(eq(locations.tenantId, ctx.tenantId), eq(locations.active, true))
    : eq(locations.tenantId, ctx.tenantId);
  return ctx.db.select().from(locations).where(where).orderBy(asc(locations.sort), asc(locations.name));
}

export async function getLocation(ctx: Ctx, id: string): Promise<Location> {
  const loc = await ctx.db.query.locations.findFirst({ where: and(eq(locations.tenantId, ctx.tenantId), eq(locations.id, id)) });
  if (!loc) throw notFound('Location');
  return loc;
}

/** Business details (Settings): the name and what receipts print. One brand per business for now (D35). */
export async function updateBrandDetails(
  ctx: Ctx,
  brandId: string,
  input: { name: string; receiptHeader: string; receiptFooter: string; vatNumber: string | null },
): Promise<void> {
  await getBrand(ctx, brandId);
  await ctx.db.update(brands).set(input).where(and(eq(brands.tenantId, ctx.tenantId), eq(brands.id, brandId)));
}

/** Change the business's logo, or take it away; returns the picture it had, to delete. */
export async function setLogo(ctx: Ctx, brandId: string, logoKey: string | null): Promise<string | null> {
  const { logoKey: old } = await getBrand(ctx, brandId);
  await ctx.db.update(brands).set({ logoKey }).where(and(eq(brands.tenantId, ctx.tenantId), eq(brands.id, brandId)));
  return old;
}

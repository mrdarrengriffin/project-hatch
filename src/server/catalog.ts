import { asc, eq } from 'drizzle-orm';
import { categories, optionGroups, options, productOptionGroups, products } from '../db/schema';
import type { Db } from './db';
import type { Allergen, Badge, DietaryTag } from './menu/labels';
import type { CatalogOptionGroup, CatalogProduct } from './pricing/types';

export interface MenuProduct extends CatalogProduct {
  description: string;
  imageKey: string | null;
  badge: Badge | null;
  allergens: Allergen[];
  tags: DietaryTag[];
}

export interface MenuCategory {
  id: string;
  name: string;
  products: MenuProduct[];
}

/** The tenant's menu: categories → products → option groups → options, in display order. */
export async function loadMenu(db: Db, tenantId: string): Promise<MenuCategory[]> {
  const [cats, prods, groups, opts, links] = await db.batch([
    db.select().from(categories).where(eq(categories.tenantId, tenantId)).orderBy(asc(categories.sort)),
    db.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.sort)),
    db.select().from(optionGroups).where(eq(optionGroups.tenantId, tenantId)),
    db.select().from(options).where(eq(options.tenantId, tenantId)).orderBy(asc(options.sort)),
    db.select().from(productOptionGroups).where(eq(productOptionGroups.tenantId, tenantId)).orderBy(asc(productOptionGroups.sort)),
  ]);

  const groupById = new Map<string, CatalogOptionGroup>(
    groups.map((g) => [
      g.id,
      {
        id: g.id,
        name: g.name,
        minSelect: g.minSelect,
        maxSelect: g.maxSelect,
        showImages: g.showImages,
        options: opts
          .filter((o) => o.groupId === g.id)
          .map((o) => ({
            id: o.id,
            name: o.name,
            pricePence: o.pricePence,
            soldOut: o.soldOut,
            isDefault: o.isDefault,
            imageKey: o.imageKey,
          })),
      },
    ]),
  );

  return cats.map((c) => ({
    id: c.id,
    name: c.name,
    products: prods
      .filter((p) => p.categoryId === c.id)
      .map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        pricePence: p.pricePence,
        soldOut: p.soldOut,
        imageKey: p.imageKey,
        badge: p.badge,
        allergens: p.allergens,
        tags: p.tags,
        groups: links
          .filter((l) => l.productId === p.id)
          .map((l) => groupById.get(l.groupId))
          .filter((g): g is CatalogOptionGroup => g !== undefined),
      })),
  }));
}

export async function loadCatalog(db: Db, tenantId: string): Promise<Map<string, CatalogProduct>> {
  const menu = await loadMenu(db, tenantId);
  return new Map(menu.flatMap((c) => c.products).map((p) => [p.id, p]));
}

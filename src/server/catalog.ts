import { asc, eq } from 'drizzle-orm';
import { categories, extras, products } from '../db/schema';
import type { Db } from './db';
import type { CatalogProduct } from './pricing/types';

export interface MenuCategory {
  id: string;
  name: string;
  products: (CatalogProduct & { description: string })[];
}

/** The tenant's menu: categories → products → extras, in display order. */
export async function loadMenu(db: Db, tenantId: string): Promise<MenuCategory[]> {
  const [cats, prods, exts] = await db.batch([
    db.select().from(categories).where(eq(categories.tenantId, tenantId)).orderBy(asc(categories.sort)),
    db.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.sort)),
    db.select().from(extras).where(eq(extras.tenantId, tenantId)).orderBy(asc(extras.sort)),
  ]);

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
        extras: exts
          .filter((e) => e.productId === p.id)
          .map((e) => ({ id: e.id, name: e.name, pricePence: e.pricePence })),
      })),
  }));
}

export async function loadCatalog(db: Db, tenantId: string): Promise<Map<string, CatalogProduct>> {
  const menu = await loadMenu(db, tenantId);
  return new Map(menu.flatMap((c) => c.products).map((p) => [p.id, p]));
}

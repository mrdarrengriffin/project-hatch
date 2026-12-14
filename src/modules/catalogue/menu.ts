import { asc, eq } from 'drizzle-orm';
import {
  categories,
  optionGroups,
  optionStock,
  options,
  productOptionGroups,
  products,
  productStock,
  stockItems,
} from '~/db/schema';
import type { Db } from '~/server/db';
import type { Allergen, Badge, DietaryTag } from '~/modules/catalogue/labels';
import type { CatalogOptionGroup, CatalogProduct } from '~/modules/catalogue/pricing/types';
import { optionInStock, productInStock, type Recipe, type StockLevels } from '~/modules/inventory/stock';

export interface MenuProduct extends CatalogProduct {
  description: string;
  imageKey: string | null;
  badge: Badge | null;
  allergens: Allergen[];
  tags: DietaryTag[];
  /** Out of stock (computed from recipes) rather than switched off by hand. */
  outOfStock: boolean;
}

export interface MenuCategory {
  id: string;
  name: string;
  products: MenuProduct[];
}

export interface Menu {
  categories: MenuCategory[];
  /** Tracked stock items; anything else is unlimited. */
  stock: StockLevels;
}

const recipesBy = <K extends string>(rows: ({ stockItemId: string; qty: number } & Record<K, string>)[], key: K) => {
  const map = new Map<string, Recipe>();
  for (const r of rows) map.set(r[key], [...(map.get(r[key]) ?? []), { stockItemId: r.stockItemId, qty: r.qty }]);
  return map;
};

/**
 * The tenant's menu: categories → products → option groups → options, in display order. `soldOut` is the
 * owner's switch OR not enough stock: a product needs its base recipe, an option needs base + option.
 * Options are judged per product (groups are shared, base recipes differ), so each product gets its own copies.
 */
export async function loadMenu(db: Db, tenantId: string): Promise<MenuCategory[]> {
  return (await loadMenuWithStock(db, tenantId)).categories;
}

export async function loadMenuWithStock(db: Db, tenantId: string): Promise<Menu> {
  const [cats, prods, groups, opts, links, items, pRecipes, oRecipes] = await db.batch([
    db.select().from(categories).where(eq(categories.tenantId, tenantId)).orderBy(asc(categories.sort)),
    db.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.sort)),
    db.select().from(optionGroups).where(eq(optionGroups.tenantId, tenantId)),
    db.select().from(options).where(eq(options.tenantId, tenantId)).orderBy(asc(options.sort)),
    db.select().from(productOptionGroups).where(eq(productOptionGroups.tenantId, tenantId)).orderBy(asc(productOptionGroups.sort)),
    db.select().from(stockItems).where(eq(stockItems.tenantId, tenantId)),
    db.select().from(productStock).where(eq(productStock.tenantId, tenantId)),
    db.select().from(optionStock).where(eq(optionStock.tenantId, tenantId)),
  ]);
  const stock: StockLevels = new Map(items.map((i) => [i.id, { name: i.name, unit: i.unit, quantity: i.quantity }]));
  const productRecipes = recipesBy(pRecipes, 'productId');
  const optionRecipes = recipesBy(oRecipes, 'optionId');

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
            recipe: optionRecipes.get(o.id) ?? [],
          })),
      },
    ]),
  );

  const categoriesOut = cats.map((c) => ({
    id: c.id,
    name: c.name,
    products: prods
      .filter((p) => p.categoryId === c.id)
      .map((p) => {
        const recipe = productRecipes.get(p.id) ?? [];
        const outOfStock = !productInStock(recipe, stock);
        return {
          id: p.id,
          name: p.name,
          description: p.description,
          pricePence: p.pricePence,
          soldOut: p.soldOut || outOfStock,
          outOfStock,
          recipe,
          imageKey: p.imageKey,
          badge: p.badge,
          allergens: p.allergens,
          tags: p.tags,
          groups: links
            .filter((l) => l.productId === p.id)
            .map((l) => groupById.get(l.groupId))
            .filter((g): g is CatalogOptionGroup => g !== undefined)
            .map((g) => ({
              ...g,
              options: g.options.map((o) => ({
                ...o,
                soldOut: o.soldOut || !optionInStock(recipe, o.recipe ?? [], stock),
              })),
            })),
        };
      }),
  }));
  return { categories: categoriesOut, stock };
}

/** For checkout: products by id, plus stock levels for the basket-wide stock check. */
export async function loadCatalog(
  db: Db,
  tenantId: string,
): Promise<{ catalog: Map<string, CatalogProduct>; stock: StockLevels }> {
  const menu = await loadMenuWithStock(db, tenantId);
  return { catalog: new Map(menu.categories.flatMap((c) => c.products).map((p) => [p.id, p])), stock: menu.stock };
}

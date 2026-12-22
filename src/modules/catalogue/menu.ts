import { priceNow } from './sale';
import { inChunks } from '~/server/chunks';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { hasFeature } from '~/modules/features/service';
import {
  categories,
  ingredients,
  itemModifierLists,
  itemModifierOverrides,
  items,
  menuItems,
  menus,
  menuSections,
  modifierLists,
  modifierRecipes,
  modifiers,
  soldOut,
  stockLevels,
  taxRates,
  variationRecipes,
  variations,
} from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Badge, DietaryTag } from './labels';
import type { Catalog, CatalogItem, CatalogModifierList } from './pricing/types';
import { modifierInStock, recipeCost, variationInStock, type IngredientCosts, type Recipe, type StockLevels } from '~/modules/inventory/stock';

/** An item as the kiosk shows it. */
export interface MenuItem extends CatalogItem {
  description: string;
  imageKey: string | null;
  badge: Badge | null;
  tags: DietaryTag[];
  quickAdd: boolean;
  /** Staff have checked its allergens (#46). */
  allergensChecked: boolean;
  /** Every variation sold out (switched off, or not enough stock on this truck). */
  soldOut: boolean;
  /** Cheapest variation, for "from £x". */
  fromPence: number;
  /** Its usual price while that variation is on sale, else null. */
  fromWasPence: number | null;
  /** When the sale ends (UTC ms), if it's on and has an end. */
  saleEndsAt: number | null;
}

export interface MenuSection {
  id: string;
  name: string;
  items: MenuItem[];
}

export interface BrandMenu {
  menuId: string | null;
  sections: MenuSection[];
  /** Every sellable variation, for pricing. */
  catalog: Catalog;
  /** The truck's tracked ingredients. */
  stock: StockLevels;
}

function recipesBy<K extends 'variationId' | 'modifierId'>(rows: ({ ingredientId: string; qty: number } & Record<K, string>)[], key: K) {
  const map = new Map<string, Recipe>();
  for (const r of rows) map.set(r[key], [...(map.get(r[key]) ?? []), { ingredientId: r.ingredientId, qty: r.qty }]);
  return map;
}

/**
 * A brand's menu: sections → items → variations and modifier lists, in display order, with per-item modifier
 * overrides applied, the brand's sold-out switches, and availability from the truck's stock. Modifiers are
 * judged per variation (a removal or extra depends on the base recipe), so they're sold out if no variation
 * of the item can take them.
 */
/**
 * `opts.saleGraceMs`: at checkout, a sale that ended this long ago still counts (SALE_GRACE_MS), so the price the
 * customer saw is the price they pay.
 */
export async function loadBrandMenu(ctx: Ctx, brandId: string, menuId?: string | null, opts: { saleGraceMs?: number } = {}): Promise<BrandMenu> {
  const t = ctx.tenantId;
  // Sales are priced as of this moment; checkout looks back by the grace so a sale ending mid-order is honoured.
  const now = Date.now() - (opts.saleGraceMs ?? 0);
  const menu = await ctx.db.query.menus.findFirst({
    where: menuId ? and(eq(menus.tenantId, t), eq(menus.brandId, brandId), eq(menus.id, menuId)) : and(eq(menus.tenantId, t), eq(menus.brandId, brandId), eq(menus.isDefault, true)),
  });
  if (!menu) return { menuId: null, sections: [], catalog: new Map(), stock: new Map() };

  const [sections, entries, cats, itemRows, vars, rates, links, lists, mods, overrides, outs, levels, ingr, vRecipes, mRecipes] = await ctx.db.batch([
    ctx.db.select().from(menuSections).where(and(eq(menuSections.tenantId, t), eq(menuSections.menuId, menu.id))).orderBy(asc(menuSections.sort)),
    ctx.db.select({ sectionId: menuItems.sectionId, itemId: menuItems.itemId }).from(menuItems).innerJoin(menuSections, eq(menuItems.sectionId, menuSections.id)).where(and(eq(menuItems.tenantId, t), eq(menuSections.menuId, menu.id))).orderBy(asc(menuItems.sort)),
    ctx.db.select().from(categories).where(eq(categories.tenantId, t)),
    ctx.db.select().from(items).where(and(eq(items.tenantId, t), eq(items.archived, false))),
    ctx.db.select().from(variations).where(and(eq(variations.tenantId, t), eq(variations.archived, false))).orderBy(asc(variations.sort)),
    ctx.db.select().from(taxRates).where(eq(taxRates.tenantId, t)),
    ctx.db.select().from(itemModifierLists).where(eq(itemModifierLists.tenantId, t)).orderBy(asc(itemModifierLists.sort)),
    ctx.db.select().from(modifierLists).where(eq(modifierLists.tenantId, t)),
    ctx.db.select().from(modifiers).where(and(eq(modifiers.tenantId, t), eq(modifiers.archived, false))).orderBy(asc(modifiers.sort)),
    ctx.db.select().from(itemModifierOverrides).where(eq(itemModifierOverrides.tenantId, t)),
    ctx.db.select().from(soldOut).where(and(eq(soldOut.tenantId, t), eq(soldOut.brandId, brandId))),
    ctx.db.select().from(stockLevels).where(and(eq(stockLevels.tenantId, t), eq(stockLevels.brandId, brandId))),
    ctx.db.select().from(ingredients).where(eq(ingredients.tenantId, t)),
    ctx.db.select().from(variationRecipes).where(eq(variationRecipes.tenantId, t)),
    ctx.db.select().from(modifierRecipes).where(eq(modifierRecipes.tenantId, t)),
  ]);

  const ingredientById = new Map(ingr.map((i) => [i.id, i]));
  // Without stock tracking (D58) nothing is counted: everything is unlimited, and orders take no stock.
  const stockOn = await hasFeature(ctx, 'stock');
  const stock: StockLevels = new Map(
    (stockOn ? levels : []).flatMap((l) => {
      const i = ingredientById.get(l.ingredientId);
      return i ? [[l.ingredientId, { name: i.name, unit: i.unit, quantity: l.quantity }] as const] : [];
    }),
  );
  const costs: IngredientCosts = new Map(ingr.map((i) => [i.id, { unit: i.unit, unitCostPence: i.unitCostPence }]));
  const vRecipeById = recipesBy(vRecipes, 'variationId');
  const mRecipeById = recipesBy(mRecipes, 'modifierId');
  const off = (target: string, id: string) => outs.some((o) => o.target === target && o.targetId === id);
  const rateById = new Map(rates.map((r) => [r.id, r.rateBp]));
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const listById = new Map(lists.map((l) => [l.id, l]));

  const built = new Map<string, MenuItem>();
  const buildItem = (itemId: string): MenuItem | null => {
    if (built.has(itemId)) return built.get(itemId)!;
    const item = itemRows.find((i) => i.id === itemId);
    if (!item) return null;
    const itemOff = off('item', item.id);
    const itemVars = vars
      .filter((v) => v.itemId === item.id)
      .map((v) => {
        const recipe = vRecipeById.get(v.id) ?? [];
        return {
          id: v.id,
          name: v.name,
          // Priced here once, so the kiosk shows and the checkout charges the same (#19).
          ...priceNow(v, item.saleEndsAt, now),
          costPence: v.costPence ?? recipeCost(recipe, costs),
          taxRateBp: v.taxRateId ? (rateById.get(v.taxRateId) ?? 0) : 0,
          icon: v.icon,
          soldOut: itemOff || off('variation', v.id) || !variationInStock(recipe, stock),
          recipe,
        };
      });
    if (!itemVars.length) return null;
    const itemLists: CatalogModifierList[] = links
      .filter((l) => l.itemId === item.id)
      .flatMap((l) => {
        const list = listById.get(l.listId);
        if (!list) return [];
        const listMods = mods
          .filter((m) => m.listId === list.id)
          .flatMap((m) => {
            const o = overrides.find((x) => x.itemId === item.id && x.modifierId === m.id);
            if (o?.hidden) return [];
            const recipe = mRecipeById.get(m.id) ?? [];
            return [
              {
                id: m.id,
                name: m.name,
                pricePence: o?.pricePence ?? m.pricePence,
                costPence: m.costPence ?? recipeCost(recipe, costs),
                allergens: m.allergens,
                diet: m.diet,
                isDefault: o?.isDefault ?? m.isDefault,
                soldOut: off('modifier', m.id) || !itemVars.some((v) => modifierInStock(v.recipe, recipe, stock)),
                imageKey: m.imageKey,
                icon: m.icon,
                recipe,
              },
            ];
          });
        return [
          {
            id: list.id,
            name: list.name,
            description: list.description,
            minSelect: l.minSelect ?? list.minSelect,
            maxSelect: l.maxSelect ?? list.maxSelect,
            display: list.display,
            modifiers: listMods,
          },
        ];
      });
    const out: MenuItem = {
      id: item.id,
      name: item.name,
      categoryName: catName.get(item.categoryId) ?? '',
      allergens: item.allergens,
      description: item.description,
      imageKey: item.imageKey,
      badge: item.badge,
      tags: item.tags,
      quickAdd: item.quickAdd,
      allergensChecked: item.allergensChecked,
      variations: itemVars,
      lists: itemLists,
      soldOut: itemVars.every((v) => v.soldOut),
      fromPence: Math.min(...itemVars.map((v) => v.pricePence)),
      fromWasPence: [...itemVars].sort((a, b) => a.pricePence - b.pricePence)[0]!.wasPence,
      saleEndsAt: itemVars.some((v) => v.wasPence !== null) ? item.saleEndsAt : null,
    };
    built.set(itemId, out);
    return out;
  };

  const sectionsOut = sections.map((s) => ({
    id: s.id,
    name: s.name,
    items: entries.filter((e) => e.sectionId === s.id).flatMap((e) => buildItem(e.itemId) ?? []),
  }));
  const catalog: Catalog = new Map(
    [...built.values()].flatMap((item) => item.variations.map((variation) => [variation.id, { item, variation }] as const)),
  );
  return { menuId: menu.id, sections: sectionsOut, catalog, stock };
}

/** Items by id for a set of ids (admin and reports). */
export async function itemNames(ctx: Ctx, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await inChunks(ids, (part) => ctx.db.select({ id: items.id, name: items.name }).from(items).where(and(eq(items.tenantId, ctx.tenantId), inArray(items.id, part))));
  return new Map(rows.map((r) => [r.id, r.name]));
}

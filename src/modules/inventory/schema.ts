import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { bool, id, tenantId } from '../../db/columns';
import { modifiers, variations } from '../catalogue/schema';
import { brands, tenants } from '../tenancy/schema';

export type StockUnit = 'each' | 'g' | 'ml';

/** Ingredients and stocked goods (patties, buns, cans), defined once per account (design §4). */
export const ingredients = sqliteTable(
  'ingredients',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    unit: text('unit').$type<StockUnit>().notNull().default('each'),
    /** Cost per 1 (each) or per 1,000 (g, ml: per kg or litre), in pence. Null = unknown. */
    unitCostPence: integer('unit_cost_pence'),
    /** Warn the kitchen when a truck's quantity falls to this level; null for no warning. */
    lowStockAt: integer('low_stock_at'),
    archived: bool('archived', false),
  },
  (t) => [index('ingredients_tenant_idx').on(t.tenantId)],
);

/** What one of a variation uses. Variations without a recipe are unlimited. */
export const variationRecipes = sqliteTable(
  'variation_recipes',
  {
    tenantId: tenantId().references(() => tenants.id),
    variationId: text('variation_id').notNull().references(() => variations.id),
    ingredientId: text('ingredient_id').notNull().references(() => ingredients.id),
    qty: integer('qty').notNull(),
  },
  (t) => [primaryKey({ columns: [t.variationId, t.ingredientId] }), index('variation_recipes_tenant_idx').on(t.tenantId)],
);

/** What choosing a modifier adds to the recipe: positive for extras, negative for removals. */
export const modifierRecipes = sqliteTable(
  'modifier_recipes',
  {
    tenantId: tenantId().references(() => tenants.id),
    modifierId: text('modifier_id').notNull().references(() => modifiers.id),
    ingredientId: text('ingredient_id').notNull().references(() => ingredients.id),
    qty: integer('qty').notNull(),
  },
  (t) => [primaryKey({ columns: [t.modifierId, t.ingredientId] }), index('modifier_recipes_tenant_idx').on(t.tenantId)],
);

/**
 * How much a truck (brand) holds: a cache of the movements ledger, updated in the same batch. Can go below
 * zero when a paid card payment races the last item; the payment stands and the count shows the shortfall.
 * An ingredient with no row for a brand isn't tracked on that truck (unlimited).
 */
export const stockLevels = sqliteTable(
  'stock_levels',
  {
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    ingredientId: text('ingredient_id').notNull().references(() => ingredients.id),
    quantity: integer('quantity').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.brandId, t.ingredientId] }), index('stock_levels_tenant_idx').on(t.tenantId)],
);

export type StockMovementKind = 'sale' | 'void_restock' | 'refund_restock' | 'delivery' | 'waste' | 'count' | 'adjust';

/** Every change to a truck's stock, append-only. */
export const stockMovements = sqliteTable(
  'stock_movements',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    ingredientId: text('ingredient_id').notNull().references(() => ingredients.id),
    delta: integer('delta').notNull(),
    kind: text('kind').$type<StockMovementKind>().notNull(),
    reasonId: text('reason_id'),
    orderId: text('order_id'),
    userId: text('user_id'),
    note: text('note').notNull().default(''),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('stock_movements_brand_idx').on(t.tenantId, t.brandId, t.at),
    index('stock_movements_order_idx').on(t.orderId),
  ],
);

/**
 * Ingredient stock: pure functions, no I/O. A recipe says how much of each ingredient one variation (or one
 * chosen modifier) uses. Usage for a basket line is (variation recipe + chosen modifiers' recipes) × quantity.
 * Anything without a recipe, or an ingredient the truck doesn't track, is unlimited.
 */
import type { StockUnit } from '~/db/schema';

export interface RecipeLine {
  ingredientId: string;
  /** Per one. Positive for variations and extras; modifiers may be negative for removals. */
  qty: number;
}
export type Recipe = readonly RecipeLine[];

/** A truck's tracked ingredients. */
export interface StockLevel {
  name: string;
  unit: StockUnit;
  quantity: number;
}
export type StockLevels = ReadonlyMap<string, StockLevel>;

/** Ingredient id → amount. */
export type Usage = Map<string, number>;

/** Used by one variation with these modifiers' recipes. A removal can't take an ingredient below zero. */
export function unitUsage(base: Recipe, modifiers: readonly Recipe[] = []): Usage {
  const usage: Usage = new Map();
  for (const line of [base, ...modifiers].flat()) {
    usage.set(line.ingredientId, (usage.get(line.ingredientId) ?? 0) + line.qty);
  }
  for (const [id, qty] of usage) if (qty <= 0) usage.delete(id);
  return usage;
}

export function lineUsage(base: Recipe, modifiers: readonly Recipe[], quantity: number): Usage {
  const usage = unitUsage(base, modifiers);
  for (const [id, qty] of usage) usage.set(id, qty * quantity);
  return usage;
}

export function sumUsage(usages: Iterable<Usage>): Usage {
  const total: Usage = new Map();
  for (const usage of usages) {
    for (const [id, qty] of usage) total.set(id, (total.get(id) ?? 0) + qty);
  }
  return total;
}

export interface Shortfall {
  ingredientId: string;
  name: string;
  needed: number;
  available: number;
}

export function shortfalls(usage: Usage, levels: StockLevels): Shortfall[] {
  const out: Shortfall[] = [];
  for (const [id, needed] of usage) {
    const level = levels.get(id);
    if (level && needed > level.quantity) {
      out.push({ ingredientId: id, name: level.name, needed, available: Math.max(0, level.quantity) });
    }
  }
  return out;
}

export function fits(usage: Usage, levels: StockLevels): boolean {
  return shortfalls(usage, levels).length === 0;
}

/** One of the variation can be made. */
export function variationInStock(base: Recipe, levels: StockLevels): boolean {
  return fits(unitUsage(base), levels);
}

/** One of the variation with this modifier can be made. */
export function modifierInStock(base: Recipe, modifier: Recipe, levels: StockLevels): boolean {
  return fits(unitUsage(base, [modifier]), levels);
}

/** What an order used of a truck's tracked ingredients. */
export interface StockUse {
  ingredientId: string;
  name: string;
  unit: StockUnit;
  qty: number;
}

export function toStockUses(usage: Usage, levels: StockLevels): StockUse[] {
  return [...usage]
    .flatMap(([ingredientId, qty]) => {
      const level = levels.get(ingredientId);
      return level ? [{ ingredientId, name: level.name, unit: level.unit, qty }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Ingredients that fell to or below their warning level with this change (they were above it before). */
export function crossedLowStock(
  after: readonly { ingredientId: string; quantity: number; lowStockAt: number | null }[],
  used: ReadonlyMap<string, number>,
): string[] {
  return after
    .filter((i) => {
      const qty = used.get(i.ingredientId);
      if (!qty || i.lowStockAt === null) return false;
      return i.quantity <= i.lowStockAt && i.quantity + qty > i.lowStockAt;
    })
    .map((i) => i.ingredientId);
}

/** Ingredient costs: pence per 1 (each) or per 1,000 (g, ml). */
export type IngredientCosts = ReadonlyMap<string, { unit: StockUnit; unitCostPence: number | null }>;

/**
 * A recipe's cost in pence, rounded; null when any ingredient's cost is unknown (so a guess never shows as a
 * margin). Negative lines (removals) don't reduce cost.
 */
export function recipeCost(recipe: Recipe, costs: IngredientCosts): number | null {
  if (recipe.length === 0) return null;
  let total = 0;
  for (const line of recipe) {
    if (line.qty <= 0) continue;
    const c = costs.get(line.ingredientId);
    if (!c || c.unitCostPence === null) return null;
    total += c.unit === 'each' ? line.qty * c.unitCostPence : (line.qty * c.unitCostPence) / 1000;
  }
  return Math.round(total);
}

/** "40" / "1,250 g" / "500 ml" */
export function formatQuantity(quantity: number, unit: StockUnit): string {
  return unit === 'each' ? String(quantity) : `${quantity.toLocaleString('en-GB')} ${unit}`;
}

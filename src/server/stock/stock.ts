/**
 * Ingredient stock: pure functions, no I/O. A recipe says how much of each stock item one product (or one
 * chosen option) uses. Usage for a basket line is (base recipe + chosen options' recipes) × quantity.
 * Anything without a recipe is unlimited.
 */

import type { StockUnit } from '../../db/schema';

export interface RecipeLine {
  stockItemId: string;
  /** Per one product. Positive for products and extras; options may be negative for removals. */
  qty: number;
}
export type Recipe = readonly RecipeLine[];

export interface StockLevel {
  name: string;
  unit: StockUnit;
  quantity: number;
}
export type StockLevels = ReadonlyMap<string, StockLevel>;

/** Stock item id → amount. */
export type Usage = Map<string, number>;

/** Stock used by one product with these options' recipes. A removal can't take an item below zero. */
export function unitUsage(base: Recipe, options: readonly Recipe[] = []): Usage {
  const usage: Usage = new Map();
  for (const line of [base, ...options].flat()) {
    usage.set(line.stockItemId, (usage.get(line.stockItemId) ?? 0) + line.qty);
  }
  for (const [id, qty] of usage) if (qty <= 0) usage.delete(id);
  return usage;
}

/** Stock used by `quantity` of a product with these options. */
export function lineUsage(base: Recipe, options: readonly Recipe[], quantity: number): Usage {
  const usage = unitUsage(base, options);
  for (const [id, qty] of usage) usage.set(id, qty * quantity);
  return usage;
}

/** Add several usages together (a basket's lines). */
export function sumUsage(usages: Iterable<Usage>): Usage {
  const total: Usage = new Map();
  for (const usage of usages) {
    for (const [id, qty] of usage) total.set(id, (total.get(id) ?? 0) + qty);
  }
  return total;
}

/** Whether there is enough of every tracked item. Items not in `levels` are untracked (unlimited). */
export function fits(usage: Usage, levels: StockLevels): boolean {
  return shortfalls(usage, levels).length === 0;
}

export interface Shortfall {
  stockItemId: string;
  name: string;
  needed: number;
  available: number;
}

export function shortfalls(usage: Usage, levels: StockLevels): Shortfall[] {
  const out: Shortfall[] = [];
  for (const [id, needed] of usage) {
    const level = levels.get(id);
    if (level && needed > level.quantity) {
      out.push({ stockItemId: id, name: level.name, needed, available: Math.max(0, level.quantity) });
    }
  }
  return out;
}

/** One product can be made from its base recipe. */
export function productInStock(base: Recipe, levels: StockLevels): boolean {
  return fits(unitUsage(base), levels);
}

/** One product with this option (on top of the base recipe) can be made. */
export function optionInStock(base: Recipe, option: Recipe, levels: StockLevels): boolean {
  return fits(unitUsage(base, [option]), levels);
}

/** What an order used, kept on the order so reports and restocks don't depend on later recipe edits. */
export interface StockUse {
  stockItemId: string;
  name: string;
  unit: StockUnit;
  qty: number;
}

/** Usage as a snapshot list (tracked items only, by name). */
export function toStockUses(usage: Usage, levels: StockLevels): StockUse[] {
  return [...usage]
    .flatMap(([stockItemId, qty]) => {
      const level = levels.get(stockItemId);
      return level ? [{ stockItemId, name: level.name, unit: level.unit, qty }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Items that fell to or below their warning level with this sale (they were above it before). */
export function crossedLowStock(
  items: readonly { id: string; quantity: number; lowStockAt: number | null }[],
  used: ReadonlyMap<string, number>,
): string[] {
  return items
    .filter((i) => {
      const qty = used.get(i.id);
      if (!qty || i.lowStockAt === null) return false;
      return i.quantity <= i.lowStockAt && i.quantity + qty > i.lowStockAt;
    })
    .map((i) => i.id);
}

/** "40 each" / "1,250 g" */
export function formatQuantity(quantity: number, unit: StockUnit): string {
  return unit === 'g' ? `${quantity.toLocaleString('en-GB')} g` : String(quantity);
}

import type { Allergen } from '~/modules/catalogue/labels';
import { ALLERGEN_ORDER } from '~/modules/catalogue/labels';
import { lineUsage, shortfalls, sumUsage, toStockUses, type StockLevels } from '~/modules/inventory/stock';
import type { BasketLineInput, Catalog, CatalogItem, PricedBasket, PricedLine, PricedModifier } from './types';

export const MAX_LINE_QUANTITY = 50;

export type PricingErrorCode =
  | 'empty'
  | 'unknown_item'
  | 'sold_out'
  | 'bad_quantity'
  | 'unknown_modifier'
  | 'modifier_sold_out'
  | 'too_few_modifiers'
  | 'too_many_modifiers'
  | 'out_of_stock';

export class PricingError extends Error {
  constructor(
    message: string,
    readonly code: PricingErrorCode,
  ) {
    super(message);
    this.name = 'PricingError';
  }
}

/** VAT inside a VAT-inclusive amount, rounded to the penny. */
export function includedTax(grossPence: number, rateBp: number): number {
  return rateBp > 0 ? Math.round((grossPence * rateBp) / (10_000 + rateBp)) : 0;
}

/** The item's allergens plus those of the chosen modifiers, in the standard order, without repeats. */
export function combinedAllergens(item: readonly Allergen[], modifiers: readonly (readonly Allergen[])[]): Allergen[] {
  const all = new Set<Allergen>([...item, ...modifiers.flat()]);
  return ALLERGEN_ORDER.filter((a) => all.has(a));
}

/** Checks an item's chosen modifiers against its lists and returns them priced, in list order. */
export function priceModifiers(item: CatalogItem, modifierIds: readonly string[]) {
  const chosen = new Set(modifierIds);
  const picked: (PricedModifier & { allergens: Allergen[]; recipe: CatalogItem['lists'][number]['modifiers'][number]['recipe'] })[] = [];
  for (const list of item.lists) {
    const inList = list.modifiers.filter((m) => chosen.has(m.id));
    for (const m of inList) chosen.delete(m.id);
    if (inList.length < list.minSelect) {
      const what = list.minSelect === 1 ? 'an option' : `${list.minSelect} options`;
      throw new PricingError(`Choose ${what} for "${list.name}" on ${item.name}.`, 'too_few_modifiers');
    }
    if (inList.length > list.maxSelect) {
      throw new PricingError(`Choose at most ${list.maxSelect} for "${list.name}" on ${item.name}.`, 'too_many_modifiers');
    }
    for (const m of inList) {
      if (m.soldOut) throw new PricingError(`${m.name} is sold out.`, 'modifier_sold_out');
      picked.push({
        modifierId: m.id,
        listName: list.name,
        name: m.name,
        pricePence: m.pricePence,
        costPence: m.costPence ?? 0,
        isDefault: m.isDefault,
        allergens: m.allergens,
        recipe: m.recipe,
      });
    }
  }
  if (chosen.size > 0) throw new PricingError(`An option for ${item.name} is no longer available.`, 'unknown_modifier');
  return picked;
}

export interface PriceOptions {
  /** Brands without a VAT number charge no VAT, whatever the items' rates. */
  vatRegistered: boolean;
  /** The truck's tracked stock; anything not in it is unlimited. */
  stock?: StockLevels;
}

/**
 * Prices a basket against a brand's menu. Pure: no I/O, integer pence only. Throws `PricingError` for anything
 * the customer must fix before paying, including the whole basket needing more stock than the truck has.
 */
export function priceBasket(input: readonly BasketLineInput[], catalog: Catalog, opts: PriceOptions): PricedBasket {
  if (input.length === 0) throw new PricingError('The basket is empty.', 'empty');
  const stock = opts.stock ?? new Map();
  const usages = [];
  const lines: PricedLine[] = [];
  for (const line of input) {
    const entry = catalog.get(line.variationId);
    if (!entry) throw new PricingError('An item in the basket is no longer available.', 'unknown_item');
    const { item, variation } = entry;
    const label = variation.name ? `${item.name} (${variation.name})` : item.name;
    if (variation.soldOut) throw new PricingError(`${label} is sold out.`, 'sold_out');
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_LINE_QUANTITY) {
      throw new PricingError(`Invalid quantity for ${label}.`, 'bad_quantity');
    }
    const mods = priceModifiers(item, line.modifierIds);
    const modifiersPence = mods.reduce((sum, m) => sum + m.pricePence, 0);
    const linePence = (variation.pricePence + modifiersPence) * line.quantity;
    const taxRateBp = opts.vatRegistered ? variation.taxRateBp : 0;
    const unitCost = (variation.costPence ?? 0) + mods.reduce((sum, m) => sum + m.costPence, 0);
    lines.push({
      itemId: item.id,
      variationId: variation.id,
      itemName: item.name,
      variationName: variation.name,
      categoryName: item.categoryName,
      quantity: line.quantity,
      unitPence: variation.pricePence,
      modifiersPence,
      linePence,
      taxRateBp,
      taxPence: includedTax(linePence, taxRateBp),
      costPence: unitCost * line.quantity,
      allergens: combinedAllergens(item.allergens, mods.map((m) => m.allergens)),
      modifiers: mods.map(({ allergens: _a, recipe: _r, ...m }) => m),
    });
    usages.push(lineUsage(variation.recipe ?? [], mods.map((m) => m.recipe ?? []), line.quantity));
  }

  const usage = sumUsage(usages);
  const short = shortfalls(usage, stock);
  if (short.length > 0) {
    const names = short.map((s) => s.name.toLowerCase()).join(' and ');
    throw new PricingError(`Sorry, there isn't enough ${names} left for this order. Please remove something.`, 'out_of_stock');
  }

  const sum = (f: (l: PricedLine) => number) => lines.reduce((s, l) => s + f(l), 0);
  const subtotalPence = sum((l) => l.linePence);
  // Discounts plug in here later (core discounts, then the `basket.price` plugin filter).
  return {
    lines,
    subtotalPence,
    taxPence: sum((l) => l.taxPence),
    totalPence: subtotalPence,
    costPence: sum((l) => l.costPence),
    stockUsed: toStockUses(usage, stock),
  };
}

export function formatPence(pence: number): string {
  return `${pence < 0 ? '-' : ''}£${(Math.abs(pence) / 100).toFixed(2)}`;
}

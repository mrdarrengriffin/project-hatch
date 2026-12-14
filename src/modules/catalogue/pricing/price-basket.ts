import { lineUsage, shortfalls, sumUsage, toStockUses, type StockLevels } from '~/modules/inventory/stock';
import type { BasketLineInput, CatalogProduct, PricedBasket, PricedLine, PricedOption } from '~/modules/catalogue/pricing/types';

export const MAX_LINE_QUANTITY = 50;

export type PricingErrorCode =
  | 'empty'
  | 'unknown_product'
  | 'sold_out'
  | 'bad_quantity'
  | 'unknown_option'
  | 'option_sold_out'
  | 'too_few_options'
  | 'too_many_options'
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

/** Checks one product's chosen options against its groups and returns them priced, in group order. */
export function priceOptions(product: CatalogProduct, optionIds: readonly string[]): PricedOption[] {
  const chosen = new Set(optionIds);
  const priced: PricedOption[] = [];

  for (const group of product.groups) {
    const picked = group.options.filter((o) => chosen.has(o.id));
    for (const o of picked) chosen.delete(o.id);

    if (picked.length < group.minSelect) {
      const what = group.minSelect === 1 ? 'an option' : `${group.minSelect} options`;
      throw new PricingError(`Choose ${what} for "${group.name}" on ${product.name}.`, 'too_few_options');
    }
    if (picked.length > group.maxSelect) {
      throw new PricingError(
        `Choose at most ${group.maxSelect} for "${group.name}" on ${product.name}.`,
        'too_many_options',
      );
    }
    for (const o of picked) {
      if (o.soldOut) throw new PricingError(`${o.name} is sold out.`, 'option_sold_out');
      priced.push({ groupId: group.id, groupName: group.name, id: o.id, name: o.name, pricePence: o.pricePence });
    }
  }

  if (chosen.size > 0) {
    throw new PricingError(`An option for ${product.name} is no longer available.`, 'unknown_option');
  }
  return priced;
}

/**
 * Prices a basket against the tenant's catalogue. Pure: no I/O, integer pence only.
 * Throws `PricingError` for anything the customer must fix before paying, including the whole basket
 * needing more stock than there is (two lines can share the last patties). `stock` lists tracked items;
 * anything not in it is unlimited.
 */
export function priceBasket(
  input: BasketLineInput[],
  catalog: ReadonlyMap<string, CatalogProduct>,
  stock: StockLevels = new Map(),
): PricedBasket {
  if (input.length === 0) throw new PricingError('The basket is empty.', 'empty');

  const lines: PricedLine[] = input.map((line) => {
    const product = catalog.get(line.productId);
    if (!product) throw new PricingError('An item in the basket is no longer available.', 'unknown_product');
    if (product.soldOut) throw new PricingError(`${product.name} is sold out.`, 'sold_out');
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_LINE_QUANTITY) {
      throw new PricingError(`Invalid quantity for ${product.name}.`, 'bad_quantity');
    }

    const options = priceOptions(product, line.optionIds);
    const unitWithOptions = product.pricePence + options.reduce((sum, o) => sum + o.pricePence, 0);
    return {
      productId: product.id,
      name: product.name,
      quantity: line.quantity,
      unitPence: product.pricePence,
      options,
      lineTotalPence: unitWithOptions * line.quantity,
    };
  });

  const usage = sumUsage(
    lines.map((line) => {
      const product = catalog.get(line.productId)!;
      const chosen = new Set(line.options.map((o) => o.id));
      const optionRecipes = product.groups.flatMap((g) => g.options.filter((o) => chosen.has(o.id)).map((o) => o.recipe ?? []));
      return lineUsage(product.recipe ?? [], optionRecipes, line.quantity);
    }),
  );
  const short = shortfalls(usage, stock);
  if (short.length > 0) {
    const names = short.map((s) => s.name.toLowerCase()).join(' and ');
    throw new PricingError(`Sorry, there isn't enough ${names} left for this order. Please remove something.`, 'out_of_stock');
  }

  const subtotalPence = lines.reduce((sum, l) => sum + l.lineTotalPence, 0);
  // Discounts plug in here later (core discounts, then the `basket.price` plugin filter).
  return { lines, subtotalPence, totalPence: subtotalPence, stockUsed: toStockUses(usage, stock) };
}

export function formatPence(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

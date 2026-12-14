import type { BasketLineInput, CatalogProduct, PricedBasket, PricedLine } from './types';

export const MAX_LINE_QUANTITY = 50;

export class PricingError extends Error {
  constructor(
    message: string,
    readonly code: 'unknown_product' | 'sold_out' | 'unknown_extra' | 'bad_quantity' | 'empty',
  ) {
    super(message);
    this.name = 'PricingError';
  }
}

/**
 * Prices a basket against the tenant's catalogue. Pure: no I/O, integer pence only.
 * Throws `PricingError` for anything the customer must fix before paying.
 */
export function priceBasket(input: BasketLineInput[], catalog: ReadonlyMap<string, CatalogProduct>): PricedBasket {
  if (input.length === 0) throw new PricingError('The basket is empty.', 'empty');

  const lines: PricedLine[] = input.map((line) => {
    const product = catalog.get(line.productId);
    if (!product) throw new PricingError('An item in the basket is no longer available.', 'unknown_product');
    if (product.soldOut) throw new PricingError(`${product.name} is sold out.`, 'sold_out');
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_LINE_QUANTITY) {
      throw new PricingError(`Invalid quantity for ${product.name}.`, 'bad_quantity');
    }

    const extras = [...new Set(line.extraIds)].map((extraId) => {
      const extra = product.extras.find((e) => e.id === extraId);
      if (!extra) throw new PricingError(`An extra for ${product.name} is no longer available.`, 'unknown_extra');
      return { id: extra.id, name: extra.name, pricePence: extra.pricePence };
    });

    const unitWithExtras = product.pricePence + extras.reduce((sum, e) => sum + e.pricePence, 0);
    return {
      productId: product.id,
      name: product.name,
      quantity: line.quantity,
      unitPence: product.pricePence,
      extras,
      lineTotalPence: unitWithExtras * line.quantity,
    };
  });

  const subtotalPence = lines.reduce((sum, l) => sum + l.lineTotalPence, 0);
  // Discounts plug in here later (core discounts, then the `basket.price` plugin filter).
  return { lines, subtotalPence, totalPence: subtotalPence };
}

export function formatPence(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

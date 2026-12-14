import type { Recipe, StockUse } from '~/modules/inventory/stock';

/** What the browser sends: ids and quantities only. Prices always come from the server. */
export interface BasketLineInput {
  productId: string;
  quantity: number;
  /** Chosen options across all of the product's groups. */
  optionIds: string[];
}

export interface CatalogOption {
  id: string;
  name: string;
  pricePence: number;
  soldOut: boolean;
  isDefault: boolean;
  imageKey?: string | null;
  /** Stock this option adds to (or, if negative, removes from) the product's recipe. */
  recipe?: Recipe;
}

export interface CatalogOptionGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  /** Display hint: photo tiles instead of text chips. */
  showImages?: boolean;
  options: CatalogOption[];
}

export interface CatalogProduct {
  id: string;
  name: string;
  pricePence: number;
  soldOut: boolean;
  groups: CatalogOptionGroup[];
  /** Stock one of this product uses before options; none means unlimited. */
  recipe?: Recipe;
}

export interface PricedOption {
  groupId: string;
  groupName: string;
  id: string;
  name: string;
  pricePence: number;
}

export interface PricedLine {
  productId: string;
  name: string;
  quantity: number;
  unitPence: number;
  options: PricedOption[];
  /** (unit + options) × quantity */
  lineTotalPence: number;
}

/** Also the order snapshot stored at payment time. */
export interface PricedBasket {
  lines: PricedLine[];
  subtotalPence: number;
  totalPence: number;
  /** Stock the order uses, taken when it's paid. Missing on orders from before stock tracking. */
  stockUsed?: StockUse[];
}

import type { ExtraDiet } from '../diet';
import type { Allergen } from '~/modules/catalogue/labels';
import type { Recipe, StockUse } from '~/modules/inventory/stock';

/** What the browser sends: ids and quantities only. Prices always come from the server. */
export interface BasketLineInput {
  variationId: string;
  quantity: number;
  /** Chosen modifiers across all of the item's lists. */
  modifierIds: string[];
}

/** A modifier as offered on one item: per-item overrides (price, default) already applied, hidden ones gone. */
export interface CatalogModifier {
  id: string;
  name: string;
  pricePence: number;
  /** Manual cost, else recipe cost; null if unknown. */
  costPence: number | null;
  allergens: Allergen[];
  /** Who it suits, before allergens; absent means everyone. */
  diet?: ExtraDiet;
  isDefault: boolean;
  soldOut: boolean;
  imageKey?: string | null;
  /** Its drawing (#34), as stored: an icon id or `no:` + id. */
  icon?: string | null;
  recipe?: Recipe;
}

export interface CatalogModifierList {
  id: string;
  name: string;
  description?: string;
  minSelect: number;
  maxSelect: number;
  display?: 'chips' | 'images';
  modifiers: CatalogModifier[];
}

export interface CatalogVariation {
  id: string;
  /** Empty for an item's only variation. */
  name: string;
  /** What it sells for now: the sale price while a sale is on (#19). */
  pricePence: number;
  /** The usual price while it's on sale, else null. */
  wasPence?: number | null;
  costPence: number | null;
  taxRateBp: number;
  soldOut: boolean;
  /** Its drawing (#34), as stored. */
  icon?: string | null;
  recipe?: Recipe;
}

export interface CatalogItem {
  id: string;
  name: string;
  categoryName: string;
  allergens: Allergen[];
  variations: CatalogVariation[];
  lists: CatalogModifierList[];
}

/** For pricing: each sellable variation with its item. */
export type Catalog = ReadonlyMap<string, { item: CatalogItem; variation: CatalogVariation }>;

export interface PricedModifier {
  modifierId: string;
  listName: string;
  name: string;
  pricePence: number;
  costPence: number;
  /** Chosen by default on the menu (e.g. "Regular" crust): the kitchen only needs to see what's different. */
  isDefault: boolean;
}

/** A priced line: exactly what `order_lines` stores. */
export interface PricedLine {
  itemId: string;
  variationId: string;
  itemName: string;
  variationName: string;
  categoryName: string;
  quantity: number;
  unitPence: number;
  modifiersPence: number;
  /** (unit + modifiers) × quantity */
  linePence: number;
  taxRateBp: number;
  /** VAT included in `linePence`. */
  taxPence: number;
  /** Whole line's cost (unknown costs count as 0). */
  costPence: number;
  /** The item's allergens plus the chosen modifiers'. */
  allergens: Allergen[];
  modifiers: PricedModifier[];
}

export interface PricedBasket {
  lines: PricedLine[];
  subtotalPence: number;
  taxPence: number;
  totalPence: number;
  costPence: number;
  /** Tracked ingredients the order uses on this truck, taken when it reaches the kitchen. */
  stockUsed: StockUse[];
}

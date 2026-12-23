import type { Diet } from '~/modules/catalogue/diet';
import { combinedAllergens, priceModifiers } from '~/modules/catalogue/pricing/price-basket';
import type { Allergen } from '~/modules/catalogue/labels';
import type { BasketLineInput } from '~/modules/catalogue/pricing/types';

/** What the kiosk page embeds for display. Prices shown here are display-only; the server re-prices. */
export interface MenuDataModifier {
  id: string;
  name: string;
  /** With this item's override already applied. */
  pricePence: number;
  soldOut: boolean;
  isDefault: boolean;
  allergens: Allergen[];
  /** The diets it suits, for "Dietary needs?". */
  suits: Diet[];
  /** Photo URL, shown when the list uses photo tiles. */
  imageUrl: string | null;
  /** Its drawing (#34): an icon id or `no:` + id; the page carries the drawings (`MenuIcons`). */
  icon?: string | null;
}

export interface MenuDataList {
  id: string;
  name: string;
  description: string;
  minSelect: number;
  maxSelect: number;
  display: 'chips' | 'images';
  modifiers: MenuDataModifier[];
}

export interface MenuDataVariation {
  id: string;
  name: string;
  pricePence: number;
  /** The usual price while this size is on sale (#19), else null. */
  wasPence?: number | null;
  soldOut: boolean;
  /** Its drawing (#34), as on extras. */
  icon?: string | null;
}

export interface MenuDataItem {
  id: string;
  name: string;
  description: string;
  allergens: Allergen[];
  tags: string[];
  /** On sale: "Save £1.50" and "ends 3pm" (or null), in English; null when not on sale. */
  sale?: { save: string; ends: string | null } | null;
  /** When its sale ends (UTC ms), so the kiosk can show the usual prices to the next customer. */
  saleEndsAt?: number | null;
  /** The diets it suits for "Dietary needs?", counting what comes with it whatever is picked (#46). */
  suits: Diet[];
  /** The allergens "Dietary needs?" judges it on: its own plus what comes with it whatever is picked (#46). */
  filterAllergens?: Allergen[];
  /** Staff have checked its allergens; when false, a customer avoiding allergens sees "Ask us" (#46), and an empty list never reads as none. */
  checked?: boolean;
  quickAdd: boolean;
  soldOut: boolean;
  /** For the basket line's thumbnail. */
  imageUrl?: string | null;
  variations: MenuDataVariation[];
  lists: MenuDataList[];
}

/** Items by id. */
export type MenuData = Record<string, MenuDataItem>;

/** The drawings a menu's sizes and extras use (#34), by icon id. */
export type MenuIcons = Record<string, string>;

export function findVariation(menu: MenuData, variationId: string) {
  for (const item of Object.values(menu)) {
    const variation = item.variations.find((v) => v.id === variationId);
    if (variation) return { item, variation };
  }
  return null;
}

const asCatalogItem = (item: MenuDataItem) => ({
  id: item.id,
  name: item.name,
  categoryName: '',
  allergens: item.allergens,
  variations: [],
  lists: item.lists.map((l) => ({ ...l, modifiers: l.modifiers.map((m) => ({ ...m, costPence: null })) })),
});

/**
 * Whether checkout would still accept this line on `menu`: the size exists and isn't sold out, and its
 * modifiers pass the same list rules the server applies (`priceModifiers`).
 */
export function lineIsValid(line: BasketLineInput, menu: MenuData): boolean {
  const found = findVariation(menu, line.variationId);
  if (!found || found.variation.soldOut || !Array.isArray(line.modifierIds)) return false;
  try {
    priceModifiers(asCatalogItem(found.item), line.modifierIds);
    return true;
  } catch {
    return false;
  }
}

const sameModifiers = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');

/** Kiosk basket kept in localStorage so a reload doesn't lose it. */
export class Basket {
  #lines: BasketLineInput[];

  constructor(
    private readonly key: string,
    private menu: MenuData,
  ) {
    this.#lines = this.#load();
  }

  get lines(): BasketLineInput[] {
    return this.#lines;
  }

  get total(): number {
    return this.#lines.reduce((sum, l) => sum + this.lineTotal(l), 0);
  }

  /** "Classic Burger (Double)". */
  /** "Classic Burger (Double)"; `tr` puts each name in the customer's language. */
  lineName(line: BasketLineInput, tr: (s: string) => string = (s) => s): string {
    const found = findVariation(this.menu, line.variationId);
    if (!found) return '';
    return found.variation.name ? `${tr(found.item.name)} (${tr(found.variation.name)})` : tr(found.item.name);
  }

  #chosen(line: BasketLineInput) {
    const found = findVariation(this.menu, line.variationId);
    return found ? found.item.lists.flatMap((l) => l.modifiers.filter((m) => line.modifierIds.includes(m.id))) : [];
  }

  /** The chosen modifiers' names, in list order, for display. */
  modifierNames(line: BasketLineInput): string[] {
    return this.#chosen(line).map((m) => m.name);
  }

  /** The item's allergens plus the chosen modifiers'. */
  allergens(line: BasketLineInput): Allergen[] {
    const found = findVariation(this.menu, line.variationId);
    return found ? combinedAllergens(found.item.allergens, this.#chosen(line).map((m) => m.allergens)) : [];
  }

  lineTotal(line: BasketLineInput): number {
    const found = findVariation(this.menu, line.variationId);
    if (!found) return 0;
    return (found.variation.pricePence + this.#chosen(line).reduce((s, m) => s + m.pricePence, 0)) * line.quantity;
  }

  add(line: BasketLineInput) {
    const same = this.#lines.find((l) => l.variationId === line.variationId && sameModifiers(l.modifierIds, line.modifierIds));
    if (same) same.quantity = Math.min(50, same.quantity + line.quantity);
    else this.#lines.push({ ...line, modifierIds: [...line.modifierIds] });
    this.#save();
  }

  /** One more or one fewer of a line; down to none removes it. */
  step(index: number, by: 1 | -1) {
    const line = this.#lines[index];
    if (!line) return;
    line.quantity = Math.min(50, line.quantity + by);
    if (line.quantity < 1) this.#lines.splice(index, 1);
    this.#save();
  }

  /** The line's item, for its photo. */
  item(line: BasketLineInput): MenuDataItem | undefined {
    return findVariation(this.menu, line.variationId)?.item;
  }

  remove(index: number) {
    this.#lines.splice(index, 1);
    this.#save();
  }

  /**
   * Switch to a newer menu (it changed while the customer was ordering). Lines that can no longer be
   * bought as chosen are removed; returns their names so the kiosk can say so.
   */
  setMenu(menu: MenuData): string[] {
    const before = this.#lines;
    const names = new Map(before.map((l) => [l, this.lineName(l) || 'An item']));
    this.menu = menu;
    this.#lines = before.filter((l) => lineIsValid(l, menu));
    const dropped = before.filter((l) => !this.#lines.includes(l));
    if (dropped.length) this.#save();
    return dropped.map((l) => names.get(l)!);
  }

  clear() {
    this.#lines = [];
    this.#save();
  }

  #load(): BasketLineInput[] {
    try {
      const raw = JSON.parse(localStorage.getItem(this.key) ?? '[]') as BasketLineInput[];
      // Drop anything no longer orderable as chosen, or saved in an older shape.
      return Array.isArray(raw) ? raw.filter((l) => lineIsValid(l, this.menu)) : [];
    } catch {
      return [];
    }
  }

  #save() {
    localStorage.setItem(this.key, JSON.stringify(this.#lines));
  }
}

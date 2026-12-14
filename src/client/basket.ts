import { priceOptions } from '~/modules/catalogue/pricing/price-basket';
import type { BasketLineInput } from '~/modules/catalogue/pricing/types';

/** What the kiosk page embeds for display. Prices shown here are display-only; the server re-prices. */
export interface MenuDataOption {
  id: string;
  name: string;
  pricePence: number;
  soldOut: boolean;
  isDefault: boolean;
  /** Photo URL, shown when the group uses photo tiles. */
  imageUrl: string | null;
}
export interface MenuDataGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  showImages: boolean;
  options: MenuDataOption[];
}
export interface MenuDataProduct {
  name: string;
  description: string;
  pricePence: number;
  soldOut: boolean;
  allergens: string[];
  tags: string[];
  groups: MenuDataGroup[];
}
export type MenuData = Record<string, MenuDataProduct>;

const sameOptions = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');

/**
 * Whether checkout would still accept this line on `menu`: the product exists and isn't sold out, and its
 * options pass the same group rules the server applies (`priceOptions`).
 */
export function lineIsValid(line: BasketLineInput, menu: MenuData): boolean {
  const p = menu[line.productId];
  if (!p || p.soldOut || !Array.isArray(line.optionIds)) return false;
  try {
    priceOptions({ id: line.productId, name: p.name, pricePence: p.pricePence, soldOut: p.soldOut, groups: p.groups }, line.optionIds);
    return true;
  } catch {
    return false;
  }
}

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

  /** The chosen options' names, in group order, for display. */
  optionNames(line: BasketLineInput): string[] {
    const p = this.menu[line.productId];
    if (!p) return [];
    return p.groups.flatMap((g) => g.options.filter((o) => line.optionIds.includes(o.id)).map((o) => o.name));
  }

  lineTotal(line: BasketLineInput): number {
    const p = this.menu[line.productId];
    if (!p) return 0;
    const optionsPence = p.groups
      .flatMap((g) => g.options)
      .filter((o) => line.optionIds.includes(o.id))
      .reduce((s, o) => s + o.pricePence, 0);
    return (p.pricePence + optionsPence) * line.quantity;
  }

  add(line: BasketLineInput) {
    const same = this.#lines.find((l) => l.productId === line.productId && sameOptions(l.optionIds, line.optionIds));
    if (same) same.quantity = Math.min(50, same.quantity + line.quantity);
    else this.#lines.push({ ...line, optionIds: [...line.optionIds] });
    this.#save();
  }

  remove(index: number) {
    this.#lines.splice(index, 1);
    this.#save();
  }

  /**
   * Switch to a newer menu (it changed while the customer was ordering). Lines that can no longer be
   * bought as chosen are removed; returns their product names so the kiosk can say so.
   */
  setMenu(menu: MenuData): string[] {
    const [before, oldMenu] = [this.#lines, this.menu];
    this.menu = menu;
    this.#lines = before.filter((l) => lineIsValid(l, menu));
    const dropped = before.filter((l) => !this.#lines.includes(l));
    if (dropped.length) this.#save();
    // The old menu still has the name if the product was deleted outright.
    return dropped.map((l) => menu[l.productId]?.name ?? oldMenu[l.productId]?.name ?? 'An item');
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

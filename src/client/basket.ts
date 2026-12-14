import type { BasketLineInput } from '../server/pricing/types';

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
  allergens: string[];
  tags: string[];
  groups: MenuDataGroup[];
}
export type MenuData = Record<string, MenuDataProduct>;

const sameOptions = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');

/** Kiosk basket kept in localStorage so a reload doesn't lose it. */
export class Basket {
  #lines: BasketLineInput[];

  constructor(
    private readonly key: string,
    private readonly menu: MenuData,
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

  clear() {
    this.#lines = [];
    this.#save();
  }

  #load(): BasketLineInput[] {
    try {
      const raw = JSON.parse(localStorage.getItem(this.key) ?? '[]') as BasketLineInput[];
      // Drop anything no longer on the menu, or saved in an older shape.
      return Array.isArray(raw) ? raw.filter((l) => this.menu[l.productId] && Array.isArray(l.optionIds)) : [];
    } catch {
      return [];
    }
  }

  #save() {
    localStorage.setItem(this.key, JSON.stringify(this.#lines));
  }
}

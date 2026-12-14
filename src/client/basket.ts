import type { BasketLineInput } from '../server/pricing/types';

export type MenuData = Record<
  string,
  { name: string; pricePence: number; extras: { id: string; name: string; pricePence: number }[] }
>;

/** Kiosk basket kept in localStorage so a reload doesn't lose it. Prices shown here are display-only. */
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

  lineTotal(line: BasketLineInput): number {
    const p = this.menu[line.productId];
    if (!p) return 0;
    const extras = line.extraIds.reduce((s, id) => s + (p.extras.find((e) => e.id === id)?.pricePence ?? 0), 0);
    return (p.pricePence + extras) * line.quantity;
  }

  add(line: BasketLineInput) {
    const extraKey = [...line.extraIds].sort().join(',');
    const same = this.#lines.find(
      (l) => l.productId === line.productId && [...l.extraIds].sort().join(',') === extraKey,
    );
    if (same) same.quantity = Math.min(50, same.quantity + line.quantity);
    else this.#lines.push({ ...line, extraIds: [...line.extraIds] });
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
      // Drop anything no longer on the menu.
      return Array.isArray(raw) ? raw.filter((l) => this.menu[l.productId]) : [];
    } catch {
      return [];
    }
  }

  #save() {
    localStorage.setItem(this.key, JSON.stringify(this.#lines));
  }
}

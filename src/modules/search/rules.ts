/**
 * Admin search (#36): how a query matches, and the fixed things it can find (pages, settings, things to do). Pure, so
 * it's tested without a database; the service adds the business's own items, extras and orders.
 */

export type ResultKind = 'do' | 'item' | 'extra' | 'order' | 'setting' | 'page';

export interface SearchResult {
  kind: ResultKind;
  title: string;
  /** One line under the title: where it lives, or what it is. */
  sub: string;
  href: string;
  /** An item's photo. */
  photo?: string | null;
  /** An item that can be marked sold out from the results (businesses with one brand). */
  soldOut?: { itemId: string; brandId: string; on: boolean };
  /** A small label at the end ("Collected", "Refunded"), and its tone. */
  pill?: { text: string; tone: 'ok' | 'warn' | 'bad' };
}

export const GROUPS: { kind: ResultKind; label: string }[] = [
  { kind: 'do', label: 'Things to do' },
  { kind: 'item', label: 'Items' },
  { kind: 'extra', label: 'Extras' },
  { kind: 'order', label: 'Orders' },
  { kind: 'setting', label: 'Settings' },
  { kind: 'page', label: 'Pages' },
];

/** Lower case, no accents or punctuation, single spaces: "Jalapeños!" → "jalapenos". */
export const normalise = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9£#]+/g, ' ')
    .trim();

/**
 * How well `query` matches: 3 the title starts with it, 2 a word of the title or `also` starts with it, 1 the title
 * contains it (3+ letters), 0 not at all. Every word of the query has to match somewhere.
 */
export function score(query: string, title: string, also = ''): number {
  const q = normalise(query);
  if (!q) return 0;
  const t = normalise(title);
  const words = `${t} ${normalise(also)}`.split(' ');
  const parts = q.split(' ');
  // "tips" finds "tip" and "tipping": a plural also matches without its s.
  const starts = (w: string, p: string) => w.startsWith(p) || (p.length > 3 && p.endsWith('s') && w.startsWith(p.slice(0, -1)));
  if (!parts.every((p) => words.some((w) => starts(w, p)) || (p.length >= 3 && t.includes(p)))) return 0;
  if (t.startsWith(q)) return 3;
  if (words.some((w) => starts(w, parts[0]!))) return 2;
  return 1;
}

/** The order number in a query ("42", "#42", "order 42"), or null. */
export function orderNumber(query: string): number | null {
  const m = /^(?:order\s*)?#?\s*(\d{1,5})$/i.exec(query.trim());
  return m ? Number(m[1]) : null;
}

/** An admin page: what the sidebar shows, with words people might use for it. */
export interface PageEntry {
  title: string;
  href: string;
  sub: string;
  words: string;
}

/** Things to do that go straight to where they're done. `need` as in staff permissions. */
export interface DoEntry {
  title: string;
  sub: string;
  href: string;
  words: string;
  need: 'orders' | 'menu' | 'stock' | 'settings' | 'owner' | null;
}

export const DOS: DoEntry[] = [
  { title: 'Pause ordering', sub: 'On Today: stop taking orders for a while', href: '/admin', words: 'pause stop break close orders', need: 'settings' },
  { title: 'Change the pause message', sub: 'Settings: what customers see while you’re paused or closed', href: '/admin/settings/pausing', words: 'pause paused closed message customers', need: 'settings' },
  { title: 'Change your opening hours', sub: 'Settings: your week, and days you’re closed', href: '/admin/settings/hours', words: 'opening hours times open close closed days holiday week', need: 'owner' },
  { title: 'Show how busy you are', sub: 'Settings: the busy badge and waiting time', href: '/admin/settings/kiosk#s-ordering-showBusy', words: 'busy wait waiting time badge', need: 'settings' },
  { title: 'Add an item', sub: 'Items', href: '/admin/items/new', words: 'add new item dish create', need: 'menu' },
  { title: 'Add a list of extras', sub: 'Extras', href: '/admin/modifiers', words: 'add new extras options modifiers list', need: 'menu' },
  { title: 'Mark things sold out', sub: 'Sold out', href: '/admin/sold-out', words: 'sold out off unavailable', need: 'stock' },
  { title: 'Refund an order', sub: 'Orders: open the order, then Refund', href: '/admin/orders', words: 'refund money back', need: 'orders' },
  { title: 'Add a card machine or kiosk', sub: 'Devices', href: '/admin/devices', words: 'add pair device kiosk card machine reader printer', need: 'owner' },
];

/** Settings a search can find: each section, and each field in it by its label and help. */
export interface SettingEntry {
  title: string;
  sub: string;
  href: string;
  words: string;
}

/** The best `limit` matches of `entries`, best first. */
export function best<T>(query: string, entries: T[], text: (e: T) => [string, string], limit: number): T[] {
  return entries
    .map((e, i) => ({ e, i, s: score(query, ...text(e)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}

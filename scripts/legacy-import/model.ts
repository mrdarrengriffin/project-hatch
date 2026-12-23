// Turns a legacy WooCommerce site (posts, meta and terms, as read by dump.ts) into Hatch's catalogue (#9): items with
// sizes, shared extra lists with per-item prices, categories, one menu per legacy location, photos and costs.
// Orders, customers and staff are never read. See docs/legacy-audit.md for how the legacy plugins store things.
import type { Row } from './dump.ts';
import type { Allergen, Badge, DietaryTag } from '../../src/modules/catalogue/labels.ts';

export interface Tables {
  posts: Row[];
  postmeta: Row[];
  terms: Row[];
  term_taxonomy: Row[];
  term_relationships: Row[];
  options: Row[];
}

export interface Variation {
  name: string;
  pricePence: number;
  costPence: number | null;
}
export interface ListUse {
  key: string;
  /** Per-item price, default or hidden, where they differ from the list's own (by the extra's `extraId`). */
  overrides: Map<string, { pricePence?: number; isDefault?: boolean; hidden?: boolean }>;
}
export interface Item {
  name: string;
  description: string;
  category: string;
  photo: string | null;
  allergens: Allergen[];
  tags?: DietaryTag[];
  badge?: Badge;
  quickAdd: boolean;
  variations: Variation[];
  lists: ListUse[];
  /** Legacy location ids the item is sold at (each becomes a menu). */
  locations: string[];
  sort: number;
}
export interface Modifier {
  extraId: string;
  name: string;
  pricePence: number;
  isDefault: boolean;
  photo: string | null;
  /** A drawing from src/modules/catalogue/icons (#34). */
  icon?: string;
}
export interface List {
  key: string;
  name: string;
  description: string;
  single: boolean;
  /** One must be chosen. */
  required?: boolean;
  modifiers: Modifier[];
}
export interface Catalogue {
  items: Item[];
  lists: List[];
  categories: string[];
  locations: { id: string; name: string }[];
  currentLocation: string | null;
  logo: string | null;
  /** The legacy kiosk showed the current location. */
  showLocation: boolean;
  /** What was left out or guessed, for the person running the import. */
  notes: string[];
}

/** Size words that legacy sites put in front of a product's name ("SINGLE Smash", "Double Smash"). */
const SIZE_WORDS = ['single', 'double', 'triple', 'small', 'medium', 'regular', 'large'];

/** "SINGLE Classic Burger" → { size: "Single", base: "Classic Burger" }. */
export function splitSize(title: string): { size: string | null; base: string } {
  const m = /^(\S+)\s+(.+)$/.exec(title.trim());
  if (m && SIZE_WORDS.includes(m[1]!.toLowerCase())) {
    const w = m[1]!.toLowerCase();
    return { size: w[0]!.toUpperCase() + w.slice(1), base: m[2]! };
  }
  return { size: null, base: title.trim() };
}

/**
 * Legacy allergen terms → Hatch's 14. Wheat and barley are cereals containing gluten; dairy is milk. "Shellfish" on a
 * UK label can mean crustaceans or molluscs, so it marks both (#46: safer to over-mark than to miss one).
 */
export function allergensOf(term: string): Allergen[] {
  const t = term.toLowerCase();
  if (/shellfish/.test(t)) return ['crustaceans', 'molluscs'];
  const one = allergenOf(t);
  return one ? [one] : [];
}

function allergenOf(t: string): Allergen | null {
  if (/gluten|wheat|barley|rye|oat|spelt/.test(t)) return 'gluten';
  if (/dairy|milk|lactose/.test(t)) return 'milk';
  if (/egg/.test(t)) return 'eggs';
  if (/sesame/.test(t)) return 'sesame';
  if (/soy/.test(t)) return 'soya';
  if (/mustard/.test(t)) return 'mustard';
  if (/celery/.test(t)) return 'celery';
  if (/peanut/.test(t)) return 'peanuts';
  if (/nut/.test(t)) return 'nuts';
  if (/fish/.test(t)) return 'fish';
  if (/crustacean|prawn|shrimp|crab|lobster/.test(t)) return 'crustaceans';
  if (/mollusc|mussel|oyster|squid/.test(t)) return 'molluscs';
  if (/lupin/.test(t)) return 'lupin';
  if (/sulph|sulfite|sulfur/.test(t)) return 'sulphites';
  return null;
}

/** "8.75" → 875; blank → null. */
export function pence(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** A description without the old kiosk's instructions ("Tap customise to choose extras."): Hatch shows the choices. */
export function withoutInstructions(text: string): string {
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/\bcustomi[sz]e\b/i.test(s))
    .join(' ')
    .trim();
}

/** Words that don't change what a list of extras is ("Add Extra Sauce Pots" is "Sauce Pot"). */
const FILLER = new Set(['a', 'an', 'the', 'add', 'extra', 'extras', 'select', 'choose', 'your', 'some', 'any', 'optional']);
const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));

/** What kind of list a group is, so near-copies on different products share one list ("Add to Sandwich", "Add extra to sandwich"). */
export function listKind(name: string, single: boolean): string {
  return `${words(name).filter((w) => !FILLER.has(w)).join(' ')}|${single ? 1 : 0}`;
}

/** Two extras are the same one: the same name, or one name ending with the other at the same price ("Homemade Lime Dip" and "Lime Dip"). */
export function sameExtra(a: { name: string; pricePence: number }, b: { name: string; pricePence: number }): boolean {
  const x = words(a.name);
  const y = words(b.name);
  if (x.join(' ') === y.join(' ')) return true;
  if (a.pricePence !== b.pricePence) return false;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 2 && long.slice(-short.length).join(' ') === short.join(' ');
}

/** Plain text from WordPress content: tags and shortcodes out, entities decoded, whitespace tidied. */
export function plain(html: string | null | undefined): string {
  return (html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, '’')
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&ndash;/g, '–')
    // Last, so "&amp;quot;" becomes the text "&quot;" and isn't decoded twice.
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCatalogue(t: Tables): Catalogue {
  const notes: string[] = [];
  const unmapped = new Set<string>();
  const meta = new Map<string, Map<string, string>>();
  for (const r of t.postmeta) {
    const id = r.post_id!;
    if (!meta.has(id)) meta.set(id, new Map());
    meta.get(id)!.set(r.meta_key!, r.meta_value ?? '');
  }
  const m = (id: string, k: string) => meta.get(id)?.get(k) ?? null;
  const posts = new Map(t.posts.map((p) => [p.ID!, p]));
  const option = (name: string) => t.options.find((o) => o.option_name === name)?.option_value ?? null;
  const file = (attachmentId: string | null) => (attachmentId ? m(attachmentId, '_wp_attached_file') : null);

  // Terms: categories and allergens per product.
  const tax = new Map(t.term_taxonomy.map((x) => [x.term_taxonomy_id!, x]));
  const termName = new Map(t.terms.map((x) => [x.term_id!, x.name!]));
  const termsOf = new Map<string, { taxonomy: string; name: string; count: number }[]>();
  for (const r of t.term_relationships) {
    const x = tax.get(r.term_taxonomy_id!);
    if (!x) continue;
    const list = termsOf.get(r.object_id!) ?? [];
    list.push({ taxonomy: x.taxonomy!, name: plain(termName.get(x.term_id!) ?? ''), count: Number(x.count ?? 0) });
    termsOf.set(r.object_id!, list);
  }

  // Locations (the store-locations plugin): each becomes a menu.
  const locations = t.posts
    .filter((p) => p.post_type === 'dgit_wsl_locations' && p.post_status === 'publish')
    .map((p) => ({ id: p.ID!, name: plain(p.post_title) }));
  const currentLocation = option('_dgit_wsl_current_location');

  // Extras (the product-extras plugin): name and price, or the linked product's.
  const extras = new Map<string, { name: string; pricePence: number; photo: string | null }>();
  for (const p of t.posts.filter((p) => p.post_type === 'dgit_wcpe_extras' && p.post_status === 'publish')) {
    const id = p.ID!;
    const linked = m(id, '_linked_to_product') === 'yes' ? m(id, '_linked_product') : null;
    let name = plain(p.post_title) || plain(m(id, '_short_description'));
    let price = pence(m(id, '_price')) ?? 0;
    if (linked && posts.has(linked)) {
      if (m(id, '_inherit_name') === 'yes') name = plain(posts.get(linked)!.post_title);
      if (m(id, '_inherit_price') === 'yes') price = pence(m(linked, '_price')) ?? price;
    }
    extras.set(id, { name, pricePence: price, photo: file(m(id, '_image')) });
  }

  // Products for sale.
  const products = t.posts
    .filter((p) => p.post_type === 'product' && p.post_status === 'publish')
    .sort((a, b) => Number(a.menu_order) - Number(b.menu_order) || Number(a.ID) - Number(b.ID));
  const skipped = t.posts.filter((p) => p.post_type === 'product' && p.post_status !== 'publish').length;
  if (skipped) notes.push(`${skipped} products that weren't for sale (private or drafts) were left out.`);

  /** A product's extra groups, as Carbon Fields stores them in meta keys like `_extra_groups|extras:extra|0:1|0|value`. */
  const groupsOf = (id: string) => {
    const g = new Map<number, { name: string; description: string; single: boolean; extras: Map<number, Record<string, string>> }>();
    for (const [k, v] of meta.get(id) ?? []) {
      if (!k.startsWith('_extra_groups|')) continue;
      const [, field, idx] = k.split('|');
      const [gi, ei] = idx!.split(':').map(Number) as [number, number | undefined];
      if (!g.has(gi)) g.set(gi, { name: '', description: '', single: false, extras: new Map() });
      const group = g.get(gi)!;
      if (field === 'name') group.name = plain(v);
      else if (field === 'description') group.description = plain(v);
      else if (field === 'select_type') group.single = v === 'single';
      else if (field!.startsWith('extras:') && ei !== undefined) {
        if (!group.extras.has(ei)) group.extras.set(ei, {});
        group.extras.get(ei)![field!.slice(7)] = v;
      }
    }
    return [...g.entries()].sort((a, b) => a[0] - b[0]).map(([, x]) => ({ ...x, extras: [...x.extras.entries()].sort((a, b) => a[0] - b[0]).map(([, e]) => e) }));
  };

  // Extra lists are shared in Hatch. Groups of the same kind on different products (the legacy sites copy and tweak
  // them per product) become one list holding every extra any of them had; each item then hides the extras its
  // product didn't offer, and keeps its own price or default where it differs. Customers see the same choices.
  const lists = new Map<string, List & { names: Map<string, number> }>();
  /** What each item chose from each list, by the list's extra id: worked into overrides once every list is complete. */
  const chosenBy = new Map<ListUse, Map<string, { pricePence: number; isDefault: boolean }>>();
  let groupCount = 0;
  const useList = (group: ReturnType<typeof groupsOf>[number]): ListUse => {
    groupCount++;
    const chosen = group.extras
      .map((e) => {
        const extraId = (e.extra ?? '').split(':').pop() ?? '';
        const x = extras.get(extraId);
        if (!x) return null;
        const price = e.override_price === 'yes' ? (pence(e.override_price_value) ?? 0) : x.pricePence;
        return { extraId, name: x.name, pricePence: price, isDefault: e.default_selected === 'yes', photo: x.photo };
      })
      .filter((x): x is Modifier => !!x && !!x.name);
    const name = group.name || 'Extras';
    const key = listKind(name, group.single);
    let list = lists.get(key);
    if (!list) lists.set(key, (list = { key, name, description: group.description, single: group.single, modifiers: [], names: new Map() }));
    list.names.set(name, (list.names.get(name) ?? 0) + 1);
    if (!list.description) list.description = group.description;
    const picks = new Map<string, { pricePence: number; isDefault: boolean }>();
    for (const c of chosen) {
      let mod = list.modifiers.find((x) => x.extraId === c.extraId) ?? list.modifiers.find((x) => sameExtra(x, c));
      if (!mod) list.modifiers.push((mod = { ...c }));
      else if (c.name.length < mod.name.length && sameExtra(mod, c)) mod.name = c.name; // the plainer name
      if (!mod.photo) mod.photo = c.photo;
      picks.set(mod.extraId, { pricePence: c.pricePence, isDefault: c.isDefault });
    }
    const use: ListUse = { key, overrides: new Map() };
    chosenBy.set(use, picks);
    return use;
  };

  // Items: "SINGLE X" and "DOUBLE X" become one item X with two sizes; the same product listed twice (once per
  // location) at the same price becomes one item on both menus.
  const items: Item[] = [];
  let merged = 0;
  for (const p of products) {
    const id = p.ID!;
    const title = plain(p.post_title);
    const { size, base } = splitSize(title);
    const terms = termsOf.get(id) ?? [];
    const cats = terms.filter((x) => x.taxonomy === 'product_cat').sort((a, b) => a.count - b.count);
    const category = splitSize(cats[0]?.name ?? 'Menu').base;
    const price = pence(m(id, '_regular_price')) ?? pence(m(id, '_price')) ?? 0;
    const variation: Variation = { name: size ?? '', pricePence: price, costPence: pence(m(id, '_wc_cog_cost')) };
    const locs = [...(meta.get(id) ?? [])].filter(([k]) => k.startsWith('_store_locations|')).map(([, v]) => v);
    const existing = items.find(
      (i) => i.name.toLowerCase() === base.toLowerCase() && (size ? i.variations.every((v) => v.name !== size) : i.variations.length === 1 && i.variations[0]!.pricePence === price && !i.variations[0]!.name),
    );
    const allergenTerms = terms.filter((x) => x.taxonomy === 'pa_allergens').map((x) => x.name);
    for (const term of allergenTerms) if (!allergensOf(term).length) unmapped.add(term);
    const allergens = [...new Set(allergenTerms.flatMap(allergensOf))];
    if (existing) {
      merged++;
      // The same dish at another price or location keeps every allergen either listing names (#46).
      existing.allergens = [...new Set([...existing.allergens, ...allergens])];
      if (size) existing.variations.push(variation);
      for (const l of locs) if (!existing.locations.includes(l)) existing.locations.push(l);
      continue;
    }
    items.push({
      name: base,
      description: withoutInstructions(plain(p.post_excerpt) || plain(p.post_content)),
      category,
      photo: file(m(id, '_thumbnail_id')),
      allergens,
      quickAdd: m(id, '_bkt_quick_add') === 'yes',
      variations: [variation],
      lists: groupsOf(id).filter((g) => g.extras.length).map(useList),
      locations: locs,
      sort: items.length + 1,
    });
  }
  // The same list twice on one item (two near-copies on one product) is one use.
  for (const i of items) {
    const seen = new Map<string, ListUse>();
    i.lists = i.lists.filter((u) => {
      const first = seen.get(u.key);
      if (!first) return seen.set(u.key, u), true;
      for (const [id, pick] of chosenBy.get(u)!) chosenBy.get(first)!.set(id, pick);
      return false;
    });
  }
  // Each list's price and default for an extra are what most items chose; an item that differs, or didn't offer the
  // extra at all, gets an override.
  const uses = items.flatMap((i) => i.lists);
  for (const list of lists.values()) {
    const mine = uses.filter((u) => u.key === list.key);
    for (const mod of list.modifiers) {
      const picks = mine.map((u) => chosenBy.get(u)!.get(mod.extraId)).filter((p) => !!p);
      const mostly = <T,>(values: T[]) => [...values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1])[0]![0];
      if (picks.length) ((mod.pricePence = mostly(picks.map((p) => p.pricePence))), (mod.isDefault = mostly(picks.map((p) => p.isDefault))));
      for (const u of mine) {
        const pick = chosenBy.get(u)!.get(mod.extraId);
        const o: { pricePence?: number; isDefault?: boolean; hidden?: boolean } = {};
        if (!pick) o.hidden = true;
        else {
          if (pick.pricePence !== mod.pricePence) o.pricePence = pick.pricePence;
          if (pick.isDefault !== mod.isDefault) o.isDefault = pick.isDefault;
        }
        if (Object.keys(o).length) u.overrides.set(mod.extraId, o);
      }
    }
    // The name most products used.
    list.name = [...list.names].sort((a, b) => b[1] - a[1])[0]![0];
  }
  if (groupCount > lists.size) notes.push(`${groupCount} extra groups on products became ${lists.size} shared lists; items hide the extras their product didn't offer.`);

  // Sizes smallest first, as the kiosk shows them.
  for (const i of items) i.variations.sort((a, b) => SIZE_WORDS.indexOf(a.name.toLowerCase()) - SIZE_WORDS.indexOf(b.name.toLowerCase()));
  if (unmapped.size) notes.push(`Allergen terms that match none of the 14 were left off (check these dishes by hand): ${[...unmapped].join(', ')}.`);
  if (merged) notes.push(`${merged} products were folded into others: sizes of one item, or the same product listed for another location.`);
  const sized = items.filter((i) => i.variations.length > 1);
  if (sized.length) notes.push(`Items with sizes take the extras of their first size: ${sized.map((i) => i.name).join(', ')}.`);
  const sameName = items.filter((i, k) => items.findIndex((j) => j.name.toLowerCase() === i.name.toLowerCase()) !== k);
  if (sameName.length) notes.push(`Listed twice at different prices (kept as two items, one per location's menu): ${[...new Set(sameName.map((i) => i.name))].join(', ')}.`);

  // The logo: the active theme's custom logo.
  const theme = option('stylesheet');
  const mods = theme ? option(`theme_mods_${theme}`) : null;
  const logoId = mods ? /s:11:"custom_logo";i:(\d+);/.exec(mods)?.[1] ?? null : null;

  const categories = [...new Set(items.map((i) => i.category))];
  const showLocation = option('_bkt_display_store_location') === 'yes';
  return { items, lists: [...lists.values()].map(({ names: _, ...l }) => l), categories, locations, currentLocation, logo: file(logoId), showLocation, notes };
}

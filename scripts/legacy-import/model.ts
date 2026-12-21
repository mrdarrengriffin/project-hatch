// Turns a legacy WooCommerce site (posts, meta and terms, as read by dump.ts) into Hatch's catalogue (#9): items with
// sizes, shared extra lists with per-item prices, categories, one menu per legacy location, photos and costs.
// Orders, customers and staff are never read. See docs/legacy-audit.md for how the legacy plugins store things.
import type { Row } from './dump.ts';
import type { Allergen } from '../../src/modules/catalogue/labels.ts';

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
  /** Per-item price and default, where they differ from the list's own. */
  overrides: Map<string, { pricePence?: number; isDefault?: boolean }>;
}
export interface Item {
  name: string;
  description: string;
  category: string;
  photo: string | null;
  allergens: Allergen[];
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
}
export interface List {
  key: string;
  name: string;
  description: string;
  single: boolean;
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

/** Legacy allergen terms → Hatch's 14. Wheat and barley are cereals containing gluten; dairy is milk. */
export function allergenOf(term: string): Allergen | null {
  const t = term.toLowerCase();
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

/** Plain text from WordPress content: tags and shortcodes out, entities decoded, whitespace tidied. */
export function plain(html: string | null | undefined): string {
  return (html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, '’')
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&ndash;/g, '–')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCatalogue(t: Tables): Catalogue {
  const notes: string[] = [];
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

  // Extra lists are shared in Hatch: the same group (name, choice and extras) on several products is one list, with
  // a per-item price or default where a product's differs from the first one's.
  const lists = new Map<string, List>();
  const useList = (group: ReturnType<typeof groupsOf>[number]): ListUse => {
    const chosen = group.extras
      .map((e) => {
        const extraId = (e.extra ?? '').split(':').pop() ?? '';
        const x = extras.get(extraId);
        if (!x) return null;
        const price = e.override_price === 'yes' ? (pence(e.override_price_value) ?? 0) : x.pricePence;
        return { extraId, name: x.name, pricePence: price, isDefault: e.default_selected === 'yes', photo: x.photo };
      })
      .filter((x): x is Modifier => !!x && !!x.name);
    const key = `${group.name.toLowerCase()}|${group.single ? 1 : 0}|${chosen.map((c) => c.extraId).join(',')}`;
    const overrides = new Map<string, { pricePence?: number; isDefault?: boolean }>();
    const list = lists.get(key);
    if (!list) lists.set(key, { key, name: group.name || 'Extras', description: group.description, single: group.single, modifiers: chosen });
    else
      for (const c of chosen) {
        const base = list.modifiers.find((x) => x.extraId === c.extraId)!;
        const o: { pricePence?: number; isDefault?: boolean } = {};
        if (base.pricePence !== c.pricePence) o.pricePence = c.pricePence;
        if (base.isDefault !== c.isDefault) o.isDefault = c.isDefault;
        if (Object.keys(o).length) overrides.set(c.extraId, o);
      }
    return { key, overrides };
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
    if (existing) {
      merged++;
      if (size) existing.variations.push(variation);
      for (const l of locs) if (!existing.locations.includes(l)) existing.locations.push(l);
      continue;
    }
    const allergens = [...new Set(terms.filter((x) => x.taxonomy === 'pa_allergens').map((x) => allergenOf(x.name)).filter((a): a is Allergen => !!a))];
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
  // Sizes smallest first, as the kiosk shows them.
  for (const i of items) i.variations.sort((a, b) => SIZE_WORDS.indexOf(a.name.toLowerCase()) - SIZE_WORDS.indexOf(b.name.toLowerCase()));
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
  return { items, lists: [...lists.values()], categories, locations, currentLocation, logo: file(logoId), showLocation, notes };
}

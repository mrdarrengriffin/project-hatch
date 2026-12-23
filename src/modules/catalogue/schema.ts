import type { ContainerId } from '../ai/photos/looks';
import type { ExtraDiet } from './diet';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { bool, id, sort, tenantId, timestamp } from '../../db/columns';
import { brands, tenants } from '../tenancy/schema';
import type { Allergen, Badge, DietaryTag } from './labels';

/**
 * The catalogue (design §3), shared by the account's brands; brands choose what they sell through menus.
 * Category ─< Item ─< Variation; Item ─< ItemModifierList >─ ModifierList ─< Modifier.
 */

/** Reporting group, and the default menu sections. */
export const categories = sqliteTable(
  'categories',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    sort: sort(),
    /** What new AI photos of its dishes are shown in (D87); null is as photographed. */
    photoContainer: text('photo_container').$type<ContainerId>(),
  },
  (t) => [index('categories_tenant_idx').on(t.tenantId)],
);

/** A VAT rate items can carry. Prices are always VAT-inclusive; ignored for brands without a VAT number. */
export const taxRates = sqliteTable('tax_rates', {
  id: id(),
  tenantId: tenantId().references(() => tenants.id),
  name: text('name').notNull(),
  rateBp: integer('rate_bp').notNull(),
  sort: sort(),
});

export const items = sqliteTable(
  'items',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    categoryId: text('category_id').notNull().references(() => categories.id),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    imageKey: text('image_key'),
    /** Staff's own photo, kept while an AI-enhanced one is in use (`image_key`), so it can be restored. */
    originalImageKey: text('original_image_key'),
    allergens: text('allergens', { mode: 'json' }).$type<Allergen[]>().notNull().default([]),
    tags: text('tags', { mode: 'json' }).$type<DietaryTag[]>().notNull().default([]),
    badge: text('badge').$type<Badge>(),
    /** When the sizes' sale prices stop (UTC ms); null = until they're removed. */
    saleEndsAt: integer('sale_ends_at'),
    /** Offer "Add" straight from the menu as well as "Customise", when no choice is required. */
    quickAdd: bool('quick_add', true),
    /** Staff have checked the allergens; until then a customer using the filter sees "Ask us" (#46, D68). */
    allergensChecked: bool('allergens_checked', false),
    /** How much of a time slot one of these takes (#58, D85): 0 needs no cooking, 2 or more is slow. */
    portions: integer('portions').notNull().default(1),
    sort: sort(),
    archived: bool('archived', false),
  },
  (t) => [index('items_tenant_idx').on(t.tenantId, t.categoryId)],
);

/** A size or portion. Every item has at least one; a lone variation shows no size picker. */
export const variations = sqliteTable(
  'variations',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    itemId: text('item_id').notNull().references(() => items.id),
    /** Empty for an item's only variation. */
    name: text('name').notNull().default(''),
    pricePence: integer('price_pence').notNull(),
    /** On sale for this, until the item's sale ends (#19, D61); null when not on sale. */
    salePricePence: integer('sale_price_pence'),
    /** Manual cost; when null, the recipe's cost is used if every ingredient has one. */
    costPence: integer('cost_pence'),
    taxRateId: text('tax_rate_id').references(() => taxRates.id),
    sku: text('sku'),
    /** A drawing shown on the kiosk's size tile (#34): an id from catalogue/icons, `no:` + id crossed out; null = none. */
    icon: text('icon'),
    sort: sort(),
    archived: bool('archived', false),
  },
  (t) => [index('variations_item_idx').on(t.tenantId, t.itemId)],
);

/** A reusable set of choices: "Add to burger" (0-3), "Remove" (free), "Choose a sauce" (exactly 1). */
export const modifierLists = sqliteTable(
  'modifier_lists',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    /** 1+ makes the list required. */
    minSelect: integer('min_select').notNull().default(0),
    /** 1 makes it a single choice. */
    maxSelect: integer('max_select').notNull().default(1),
    display: text('display').$type<'chips' | 'images'>().notNull().default('chips'),
  },
  (t) => [index('modifier_lists_tenant_idx').on(t.tenantId)],
);

export const modifiers = sqliteTable(
  'modifiers',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    listId: text('list_id').notNull().references(() => modifierLists.id),
    name: text('name').notNull(),
    shortDescription: text('short_description').notNull().default(''),
    imageKey: text('image_key'),
    /** A drawing for this extra (#34), as on sizes; a photo, when there is one, shows instead in photo tiles. */
    icon: text('icon'),
    /** Added to the variation price; 0 for free choices such as "No onion". */
    pricePence: integer('price_pence').notNull().default(0),
    costPence: integer('cost_pence'),
    /** Allergens this choice adds (cheese → milk). */
    allergens: text('allergens', { mode: 'json' }).$type<Allergen[]>().notNull().default([]),
    /**
     * Who it suits (bacon: neither); allergens rule more out (cheese → not vegan). New extras start as not set (#46,
     * D68): Hatch fills that in on insert. The column's own default stays 'vegan' because changing it would rebuild the
     * table; raw SQL inserts (seed, importer) set it themselves.
     */
    diet: text('diet').$type<ExtraDiet>().notNull().default('vegan').$defaultFn(() => 'unset'),
    isDefault: bool('is_default', false),
    sort: sort(),
    archived: bool('archived', false),
  },
  (t) => [index('modifiers_list_idx').on(t.tenantId, t.listId)],
);

/** A list offered on an item, in display order, optionally with its own min/max. */
export const itemModifierLists = sqliteTable(
  'item_modifier_lists',
  {
    tenantId: tenantId().references(() => tenants.id),
    itemId: text('item_id').notNull().references(() => items.id),
    listId: text('list_id').notNull().references(() => modifierLists.id),
    sort: sort(),
    minSelect: integer('min_select'),
    maxSelect: integer('max_select'),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.listId] }), index('iml_tenant_idx').on(t.tenantId)],
);

/** Per-item changes to a shared modifier: its own price, default, or hidden on this item. */
export const itemModifierOverrides = sqliteTable(
  'item_modifier_overrides',
  {
    tenantId: tenantId().references(() => tenants.id),
    itemId: text('item_id').notNull().references(() => items.id),
    modifierId: text('modifier_id').notNull().references(() => modifiers.id),
    pricePence: integer('price_pence'),
    isDefault: integer('is_default', { mode: 'boolean' }),
    hidden: bool('hidden', false),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.modifierId] }), index('imo_tenant_idx').on(t.tenantId)],
);

/** What a brand sells, in what order. Locations pick one (ordering settings); otherwise the default. */
export const menus = sqliteTable(
  'menus',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    name: text('name').notNull(),
    isDefault: bool('is_default', false),
  },
  (t) => [index('menus_brand_idx').on(t.tenantId, t.brandId)],
);

export const menuSections = sqliteTable(
  'menu_sections',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    menuId: text('menu_id').notNull().references(() => menus.id),
    name: text('name').notNull(),
    sort: sort(),
  },
  (t) => [index('menu_sections_menu_idx').on(t.menuId)],
);

export const menuItems = sqliteTable(
  'menu_items',
  {
    tenantId: tenantId().references(() => tenants.id),
    sectionId: text('section_id').notNull().references(() => menuSections.id),
    itemId: text('item_id').notNull().references(() => items.id),
    sort: sort(),
  },
  (t) => [primaryKey({ columns: [t.sectionId, t.itemId] }), index('menu_items_tenant_idx').on(t.tenantId)],
);

export type SoldOutTarget = 'item' | 'variation' | 'modifier';

/** Staff "sold out" switches, per brand, so one truck running out doesn't hide it on the other. */
export const soldOut = sqliteTable(
  'sold_out',
  {
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    target: text('target').$type<SoldOutTarget>().notNull(),
    targetId: text('target_id').notNull(),
    setBy: text('set_by'),
    setAt: timestamp('set_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.brandId, t.target, t.targetId] })],
);

/**
 * The owner's translations of the menu for the kiosk's other languages (#18), keyed by the English wording: a size
 * called "Single" or an extra "No onion" is translated once wherever it appears. Renaming a dish leaves its old
 * translation unused and the new name to translate.
 */
export const menuTranslations = sqliteTable(
  'menu_translations',
  {
    tenantId: tenantId().references(() => tenants.id),
    lang: text('lang').notNull(),
    source: text('source').notNull(),
    text: text('text').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.lang, t.source] })],
);

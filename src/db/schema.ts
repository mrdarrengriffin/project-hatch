import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { Allergen, Badge, DietaryTag } from '../modules/catalogue/labels';

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch('subsec') * 1000)`);

/** A truck business. Resolved from the subdomain (`<slug>.<domain>`). */
export const tenants = sqliteTable('tenants', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  orderingOpen: integer('ordering_open', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
});

/**
 * `owner`: everything for their truck. `staff`: KDS, orders, sold out.
 * `platform`: runs the hosted service; not tied to a tenant (tenant_id is null).
 */
export type Role = 'owner' | 'staff' | 'platform';

export const users = sqliteTable(
  'users',
  {
    id: id(),
    tenantId: text('tenant_id').references(() => tenants.id),
    /** Stored lower-cased and trimmed. */
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role').$type<Role>().notNull(),
    passwordHash: text('password_hash').notNull(),
    disabled: integer('disabled', { mode: 'boolean' }).notNull().default(false),
    createdAt: createdAt(),
    lastLoginAt: integer('last_login_at', { mode: 'timestamp_ms' }),
  },
  (t) => [uniqueIndex('users_tenant_email_idx').on(t.tenantId, t.email)],
);

/** Failed sign-ins, for throttling guessing. Old rows are cleared by the cron job. */
export const loginFailures = sqliteTable(
  'login_failures',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** `<tenant id or "platform">:<email>` */
    subject: text('subject').notNull(),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('login_failures_subject_idx').on(t.subject, t.at)],
);

export const categories = sqliteTable(
  'categories',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('categories_tenant_idx').on(t.tenantId)],
);

export const products = sqliteTable(
  'products',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    categoryId: text('category_id').notNull().references(() => categories.id),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    pricePence: integer('price_pence').notNull(),
    soldOut: integer('sold_out', { mode: 'boolean' }).notNull().default(false),
    sort: integer('sort').notNull().default(0),
    /** R2 object key of the product photo (uploads arrive with the admin). */
    imageKey: text('image_key'),
    badge: text('badge').$type<Badge>(),
    allergens: text('allergens', { mode: 'json' }).$type<Allergen[]>().notNull().default([]),
    tags: text('tags', { mode: 'json' }).$type<DietaryTag[]>().notNull().default([]),
  },
  (t) => [index('products_tenant_idx').on(t.tenantId)],
);

/**
 * A set of choices offered on products, e.g. "Choose your crust" (pick exactly 1) or
 * "Add to burger" (pick 0-3). Owned by the tenant and reusable across products.
 */
export const optionGroups = sqliteTable(
  'option_groups',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    /** Fewest options the customer must pick; 1+ makes the group required. */
    minSelect: integer('min_select').notNull().default(0),
    /** Most options the customer may pick; 1 makes it a single choice. */
    maxSelect: integer('max_select').notNull().default(1),
    /** Show options as photo tiles rather than text chips. */
    showImages: integer('show_images', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('option_groups_tenant_idx').on(t.tenantId)],
);

export const options = sqliteTable(
  'options',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    groupId: text('group_id').notNull().references(() => optionGroups.id),
    name: text('name').notNull(),
    /** Added to the product price; 0 for free choices such as "No onion". */
    pricePence: integer('price_pence').notNull().default(0),
    soldOut: integer('sold_out', { mode: 'boolean' }).notNull().default(false),
    /** Pre-selected when the product is opened. */
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    sort: integer('sort').notNull().default(0),
    imageKey: text('image_key'),
  },
  (t) => [index('options_group_idx').on(t.tenantId, t.groupId)],
);

/** Which option groups a product offers, in display order. */
export const productOptionGroups = sqliteTable(
  'product_option_groups',
  {
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    productId: text('product_id').notNull().references(() => products.id),
    groupId: text('group_id').notNull().references(() => optionGroups.id),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.groupId] }), index('pog_tenant_idx').on(t.tenantId)],
);

export type StockUnit = 'each' | 'g';

/**
 * Ingredients and stocked goods (patties, buns, cans). `quantity` can go below zero when a paid card payment
 * races the last item: the payment stands and the count shows the shortfall.
 */
export const stockItems = sqliteTable(
  'stock_items',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    quantity: integer('quantity').notNull().default(0),
    unit: text('unit').$type<StockUnit>().notNull().default('each'),
    /** Warn the kitchen when the quantity falls to this level; null for no warning. */
    lowStockAt: integer('low_stock_at'),
  },
  (t) => [index('stock_items_tenant_idx').on(t.tenantId)],
);

/** A product's recipe: stock used by one of it, before options. Products without one are unlimited. */
export const productStock = sqliteTable(
  'product_stock',
  {
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    productId: text('product_id').notNull().references(() => products.id),
    stockItemId: text('stock_item_id').notNull().references(() => stockItems.id),
    qty: integer('qty').notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.stockItemId] }), index('product_stock_tenant_idx').on(t.tenantId)],
);

/** What choosing an option adds to the product's recipe: positive for extras, negative for removals. */
export const optionStock = sqliteTable(
  'option_stock',
  {
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    optionId: text('option_id').notNull().references(() => options.id),
    stockItemId: text('stock_item_id').notNull().references(() => stockItems.id),
    qty: integer('qty').notNull(),
  },
  (t) => [primaryKey({ columns: [t.optionId, t.stockItemId] }), index('option_stock_tenant_idx').on(t.tenantId)],
);

/** Per-tenant order statuses (data, not an enum). */
export const orderStatuses = sqliteTable(
  'order_statuses',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    colour: text('colour').notNull().default('#64748b'),
    sort: integer('sort').notNull().default(0),
    /** Orders in a closed status drop off the KDS. */
    isClosed: integer('is_closed', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('order_statuses_tenant_idx').on(t.tenantId)],
);

export type PaymentState = 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded';
export type Channel = 'kiosk' | 'qr' | 'web';

export const orders = sqliteTable(
  'orders',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    /** Short daily number, allocated when the order is paid. */
    number: integer('number'),
    businessDate: text('business_date'),
    channel: text('channel').$type<Channel>().notNull(),
    paymentState: text('payment_state').$type<PaymentState>().notNull().default('pending'),
    statusId: text('status_id').references(() => orderStatuses.id),
    totalPence: integer('total_pence').notNull(),
    /** JSON snapshot of the priced basket as paid (see `OrderSnapshot`). */
    snapshot: text('snapshot', { mode: 'json' }).$type<import('../modules/catalogue/pricing/types').PricedBasket>().notNull(),
    paymentRef: text('payment_ref'),
    createdAt: createdAt(),
    paidAt: integer('paid_at', { mode: 'timestamp_ms' }),
  },
  (t) => [
    index('orders_tenant_state_idx').on(t.tenantId, t.paymentState),
    uniqueIndex('orders_tenant_number_idx').on(t.tenantId, t.businessDate, t.number),
  ],
);

/** Daily order-number counter per tenant, bumped atomically with an upsert. */
export const orderCounters = sqliteTable(
  'order_counters',
  {
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    businessDate: text('business_date').notNull(),
    last: integer('last').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.businessDate] })],
);

export type SettingsScope = 'account' | 'brand' | 'location' | 'device';

/**
 * Typed settings, layered account → brand → location → device. Each row holds only the fields that scope
 * overrides; groups and their Zod schemas live in `src/modules/settings/groups.ts`.
 */
export const settings = sqliteTable(
  'settings',
  {
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    scope: text('scope').$type<SettingsScope>().notNull(),
    /** The tenant, brand, location or device id. */
    scopeId: text('scope_id').notNull(),
    group: text('group').notNull(),
    values: text('values', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    updatedBy: text('updated_by'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.scope, t.scopeId, t.group] })],
);

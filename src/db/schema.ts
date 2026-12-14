import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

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
  },
  (t) => [index('products_tenant_idx').on(t.tenantId)],
);

/** An add-on for a product (e.g. "Extra cheese"). Modifier groups with min/max come later. */
export const extras = sqliteTable(
  'extras',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    productId: text('product_id').notNull().references(() => products.id),
    name: text('name').notNull(),
    pricePence: integer('price_pence').notNull().default(0),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('extras_product_idx').on(t.tenantId, t.productId)],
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
    snapshot: text('snapshot', { mode: 'json' }).$type<import('../server/pricing/types').PricedBasket>().notNull(),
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

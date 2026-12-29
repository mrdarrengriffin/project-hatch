import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bool, createdAt, id, sort, tenantId, timestamp } from '../../db/columns';
import type { Allergen } from '../catalogue/labels';
import type { StockUse } from '../inventory/stock';
import { tradingSessions } from '../sessions/schema';
import { brands, locations, tenants } from '../tenancy/schema';

/** Fulfilment statuses, shared by the account's brands (design §5). Tapping on the KDS moves to the next. */
export const orderStatuses = sqliteTable(
  'order_statuses',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    colour: text('colour').notNull().default('#64748b'),
    sort: sort(),
    /** Flash and show first on the KDS. */
    alerting: bool('alerting', false),
    /** Orders in a closed status drop off the KDS (after the KDS's hide delay). */
    closed: bool('closed', false),
    customerVisible: bool('customer_visible', true),
    /** Food's ready: customers who asked are told (#59). */
    ready: bool('ready', false),
  },
  (t) => [index('order_statuses_tenant_idx').on(t.tenantId)],
);

export type Channel = 'kiosk' | 'qr' | 'web' | 'staff';

/**
 * Money, separate from fulfilment. `open`: created, awaiting payment. `awaiting_cash`: in the kitchen, cash
 * not yet collected. `awaiting_card`: in the kitchen, to be paid on a standalone card machine (staff tap Paid, D49).
 * `awaiting_payment`: in the kitchen, to be paid at the window by card or cash; staff record which (#1).
 * `comped`: rung through free by staff. `failed`/`expired`: never paid.
 */
export type PaymentState =
  | 'open'
  | 'awaiting_cash'
  | 'awaiting_card'
  | 'awaiting_payment'
  | 'paid'
  | 'part_refunded'
  | 'refunded'
  /** Money still due was cancelled (a "refund" before it was paid, #49 A5): kept in the kitchen, never a sale. */
  | 'payment_cancelled'
  | 'voided'
  | 'comped'
  | 'failed'
  | 'expired';

export const orders = sqliteTable(
  'orders',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    locationId: text('location_id').references(() => locations.id),
    sessionId: text('session_id').references(() => tradingSessions.id),
    channel: text('channel').$type<Channel>().notNull(),
    deviceId: text('device_id'),
    /** Short daily number per brand, allocated when the order reaches the kitchen. */
    number: integer('number'),
    businessDate: text('business_date'),
    statusId: text('status_id').references(() => orderStatuses.id),
    paymentState: text('payment_state').$type<PaymentState>().notNull().default('open'),
    customerName: text('customer_name').notNull().default(''),
    /** Only for an order on a later day, when the owner asks for it (#58). Removed with the name (D76). */
    customerPhone: text('customer_phone').notNull().default(''),
    note: text('note').notNull().default(''),
    subtotalPence: integer('subtotal_pence').notNull(),
    /** VAT included in the total (0 when the brand isn't VAT registered). */
    taxPence: integer('tax_pence').notNull().default(0),
    tipPence: integer('tip_pence').notNull().default(0),
    totalPence: integer('total_pence').notNull(),
    /** Cost of goods as sold, for margin. */
    costPence: integer('cost_pence').notNull().default(0),
    /** Tracked ingredients this order uses, written to the stock ledger when it reaches the kitchen. */
    stockUsed: text('stock_used', { mode: 'json' }).$type<StockUse[]>().notNull().default([]),
    /** Taken in test mode (the card provider's test account, D44): no real money, left out of reports and takings. */
    test: bool('test', false),
    /**
     * A key the kiosk or phone makes for one checkout, so a request repeated on weak signal returns this order instead
     * of making a second (#47, A8). Unique per business.
     */
    checkoutKey: text('checkout_key'),
    /** Set while a void, refund or comp is under way, so a second at the same moment is refused (#49, A7). */
    adjustingAt: timestamp('adjusting_at'),
    /** The time slot the customer chose (#58, D85): its start. Null for an order made now. */
    collectAt: timestamp('collect_at'),
    /** When an order with a time joins the kitchen's queue; until then it's upcoming. */
    queueAt: timestamp('queue_at'),
    createdAt: createdAt(),
    /** When it reached the kitchen (paid, cash ordered, or comped). */
    placedAt: timestamp('placed_at'),
    statusChangedAt: timestamp('status_changed_at'),
  },
  (t) => [
    index('orders_brand_state_idx').on(t.tenantId, t.brandId, t.paymentState),
    index('orders_session_idx').on(t.sessionId),
    index('orders_queue_idx').on(t.tenantId, t.queueAt),
    uniqueIndex('orders_brand_number_idx').on(t.brandId, t.businessDate, t.number),
    uniqueIndex('orders_checkout_key_idx').on(t.tenantId, t.checkoutKey),
  ],
);

/** A line as sold: names, prices, tax, cost and allergens copied, so catalogue edits never change history. */
export const orderLines = sqliteTable(
  'order_lines',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    orderId: text('order_id').notNull().references(() => orders.id),
    itemId: text('item_id').notNull(),
    variationId: text('variation_id').notNull(),
    itemName: text('item_name').notNull(),
    variationName: text('variation_name').notNull().default(''),
    categoryName: text('category_name').notNull().default(''),
    quantity: integer('quantity').notNull(),
    /** Variation price, per unit. */
    unitPence: integer('unit_pence').notNull(),
    /** Chosen modifiers, per unit. */
    modifiersPence: integer('modifiers_pence').notNull().default(0),
    /** (unit + modifiers) × quantity. */
    linePence: integer('line_pence').notNull(),
    taxRateBp: integer('tax_rate_bp').notNull().default(0),
    taxPence: integer('tax_pence').notNull().default(0),
    /** Whole line's cost (× quantity). */
    costPence: integer('cost_pence').notNull().default(0),
    allergens: text('allergens', { mode: 'json' }).$type<Allergen[]>().notNull().default([]),
    sort: sort(),
    /** KDS item tick. */
    doneAt: timestamp('done_at'),
  },
  (t) => [index('order_lines_order_idx').on(t.orderId), index('order_lines_tenant_idx').on(t.tenantId, t.itemId)],
);

export const orderLineModifiers = sqliteTable(
  'order_line_modifiers',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    lineId: text('line_id').notNull().references(() => orderLines.id),
    modifierId: text('modifier_id').notNull(),
    listName: text('list_name').notNull(),
    name: text('name').notNull(),
    pricePence: integer('price_pence').notNull(),
    costPence: integer('cost_pence').notNull().default(0),
    /** A default choice on the menu at the time (D47): the KDS leaves it off the ticket. */
    isDefault: bool('is_default', false),
    sort: sort(),
  },
  (t) => [index('olm_line_idx').on(t.lineId), index('olm_tenant_idx').on(t.tenantId, t.modifierId)],
);

export type OrderEventKind =
  | 'created'
  | 'placed'
  | 'paid'
  | 'payment_failed'
  | 'cash_collected'
  | 'card_paid'
  | 'status_changed'
  | 'moved'
  | 'line_done'
  | 'voided'
  | 'refunded'
  | 'comped'
  | 'reprinted'
  | 'expired';

/** The audit trail of an order. */
export const orderEvents = sqliteTable(
  'order_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tenantId: tenantId().references(() => tenants.id),
    orderId: text('order_id').notNull().references(() => orders.id),
    kind: text('kind').$type<OrderEventKind>().notNull(),
    data: text('data', { mode: 'json' }).$type<Record<string, unknown>>(),
    userId: text('user_id'),
    deviceId: text('device_id'),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId)],
);

/** Daily order-number counter per brand, bumped atomically with an upsert. */
export const orderCounters = sqliteTable(
  'order_counters',
  {
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    businessDate: text('business_date').notNull(),
    last: integer('last').notNull(),
  },
  (t) => [primaryKey({ columns: [t.brandId, t.businessDate] })],
);

export type ReasonKind = 'void' | 'refund' | 'comp' | 'waste';

/** Preset reasons staff pick from, for auditing. */
export const reasons = sqliteTable(
  'reasons',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    kind: text('kind').$type<ReasonKind>().notNull(),
    label: text('label').notNull(),
    sort: sort(),
    active: bool('active', true),
  },
  (t) => [index('reasons_tenant_idx').on(t.tenantId, t.kind)],
);

export type AdjustmentKind = 'void' | 'refund' | 'comp';

/** Voids, refunds and comps: always with a reason and a person (design §5). */
export const adjustments = sqliteTable(
  'adjustments',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    orderId: text('order_id').notNull().references(() => orders.id),
    /** Null = the whole order. */
    lineId: text('line_id'),
    kind: text('kind').$type<AdjustmentKind>().notNull(),
    amountPence: integer('amount_pence').notNull(),
    reasonId: text('reason_id').references(() => reasons.id),
    reasonLabel: text('reason_label').notNull(),
    note: text('note').notNull().default(''),
    restock: bool('restock', false),
    userId: text('user_id'),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('adjustments_order_idx').on(t.orderId), index('adjustments_tenant_idx').on(t.tenantId, t.at)],
);

/**
 * What each brand's waiting time learned from its recent orders (issue #16, D59), refreshed daily by a scheduled job.
 * Used when ordering's `waitFrom` is `learned`; no row until there are enough finished orders.
 */
export const waitModels = sqliteTable(
  'wait_models',
  {
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    /** Tenths of a minute, so halves are exact. */
    baseTenths: integer('base_tenths').notNull(),
    perOrderTenths: integer('per_order_tenths').notNull(),
    /** How many finished orders it was learned from. */
    samples: integer('samples').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.brandId] })],
);

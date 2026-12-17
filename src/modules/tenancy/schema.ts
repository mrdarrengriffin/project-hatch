import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bool, createdAt, id, sort, tenantId, timestamp } from '../../db/columns';

export const BUSINESS_STATUSES = ['trial', 'active', 'paused', 'cancelled'] as const;
export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];

/** The operator's account (design §2). Resolved from the subdomain; every other row carries its id. */
export const tenants = sqliteTable('tenants', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  /** Secret in the address the business's printers poll (CloudPRNT, D33); made on first use. */
  printerKey: text('printer_key'),
  /** Set in the Console (issue #12). A label only for now: real effects come with billing (D46). */
  status: text('status').$type<BusinessStatus>().notNull().default('active'),
  /** The Console's own notes about the business; never shown to the business. */
  notes: text('notes').notNull().default(''),
  createdAt: createdAt(),
});

/** A trading business or truck: its own Square account, menus, devices, stock and takings. */
export const brands = sqliteTable(
  'brands',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    receiptHeader: text('receipt_header').notNull().default(''),
    receiptFooter: text('receipt_footer').notNull().default(''),
    logoKey: text('logo_key'),
    /** Null when the brand isn't VAT registered: no VAT on receipts or reports. */
    vatNumber: text('vat_number'),
    sort: sort(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('brands_tenant_slug_idx').on(t.tenantId, t.slug)],
);

/** One Square seller account per brand, linked by OAuth. Tokens are encrypted at rest. */
export const squareConnections = sqliteTable('square_connections', {
  brandId: text('brand_id').primaryKey().references(() => brands.id),
  tenantId: tenantId().references(() => tenants.id),
  environment: text('environment').$type<'sandbox' | 'production'>().notNull(),
  merchantId: text('merchant_id').notNull(),
  squareLocationId: text('square_location_id'),
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  connectedAt: createdAt(),
});

/** A pitch or site. Shared by the account's brands. */
export const locations = sqliteTable(
  'locations',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    name: text('name').notNull(),
    address: text('address').notNull().default(''),
    notes: text('notes').notNull().default(''),
    active: bool('active', true),
    sort: sort(),
  },
  (t) => [index('locations_tenant_idx').on(t.tenantId)],
);

/** Opening hours shown to customers. Several rows on one weekday = split sessions. Weekday 1 = Monday. */
export const locationHours = sqliteTable(
  'location_hours',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    locationId: text('location_id').notNull().references(() => locations.id),
    weekday: integer('weekday').notNull(),
    /** Local time, HH:MM. */
    opens: text('opens').notNull(),
    closes: text('closes').notNull(),
  },
  (t) => [index('location_hours_location_idx').on(t.locationId)],
);

export const locationClosures = sqliteTable(
  'location_closures',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    locationId: text('location_id').notNull().references(() => locations.id),
    /** YYYY-MM-DD, local. */
    date: text('date').notNull(),
    reason: text('reason').notNull().default(''),
  },
  (t) => [index('location_closures_location_idx').on(t.locationId, t.date)],
);

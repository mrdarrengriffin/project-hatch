import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId } from '../../db/columns';
import { orders } from '../orders/schema';
import { brands, locations, tenants } from '../tenancy/schema';

/** The space an order's food takes: one row for each slot it uses (#58, D85). Removed when the order is cancelled. */
export const slotBookings = sqliteTable(
  'slot_bookings',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    locationId: text('location_id').notNull().references(() => locations.id),
    orderId: text('order_id').notNull().references(() => orders.id),
    /** When the slot starts, UTC ms. */
    startsAt: integer('starts_at').notNull(),
    /** Copied from the dishes when booked, or 1 when the business counts orders. */
    portions: integer('portions').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('slot_bookings_slot_idx').on(t.tenantId, t.brandId, t.locationId, t.startsAt),
    uniqueIndex('slot_bookings_order_idx').on(t.orderId, t.startsAt),
  ],
);

/** A slot staff closed, or gave a different limit. */
export const slotChanges = sqliteTable(
  'slot_changes',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    locationId: text('location_id').notNull().references(() => locations.id),
    startsAt: integer('starts_at').notNull(),
    /** What it takes instead of the usual; 0 = closed. */
    slotLimit: integer('slot_limit').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('slot_changes_slot_idx').on(t.tenantId, t.brandId, t.locationId, t.startsAt)],
);

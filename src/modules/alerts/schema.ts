import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import { orders } from '../orders/schema';
import { tenants } from '../tenancy/schema';

/** A phone that asked for notifications about one order (#59, D90). Deleted a day after the order. */
export const orderAlerts = sqliteTable(
  'order_alerts',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    orderId: text('order_id').notNull().references(() => orders.id),
    /** Where the phone's maker takes messages for it, and the keys only that phone can read them with. */
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    /** The site's address when they asked: the phone makers want to know who's sending. */
    origin: text('origin').notNull(),
    lang: text('lang').notNull().default('en'),
    /** Minutes before collection; null for no reminder. */
    remindBefore: integer('remind_before'),
    remindedAt: timestamp('reminded_at'),
    readyAt: timestamp('ready_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('order_alerts_order_endpoint_idx').on(t.orderId, t.endpoint), index('order_alerts_due_idx').on(t.remindedAt, t.tenantId)],
);

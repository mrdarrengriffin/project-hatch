import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import { adjustments, orders } from '../orders/schema';
import { brands, tenants } from '../tenancy/schema';

export type Tender = 'card_terminal' | 'card_online' | 'cash';
export type PaymentRowState = 'pending' | 'completed' | 'failed' | 'cancelled';

/**
 * Money taken for an order (design §5). Card state comes only from Square webhooks (or the simulator).
 * Cash starts `pending` and completes when staff mark it collected.
 */
export const payments = sqliteTable(
  'payments',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    orderId: text('order_id').notNull().references(() => orders.id),
    tender: text('tender').$type<Tender>().notNull(),
    amountPence: integer('amount_pence').notNull(),
    tipPence: integer('tip_pence').notNull().default(0),
    state: text('state').$type<PaymentRowState>().notNull().default('pending'),
    squareCheckoutId: text('square_checkout_id'),
    squarePaymentId: text('square_payment_id'),
    deviceId: text('device_id'),
    collectedBy: text('collected_by'),
    createdAt: createdAt(),
    completedAt: timestamp('completed_at'),
  },
  (t) => [index('payments_order_idx').on(t.orderId), index('payments_brand_idx').on(t.tenantId, t.brandId, t.createdAt)],
);

/** Money given back. Card refunds go through Square; cash refunds are recorded as cash out of the till. */
export const refunds = sqliteTable(
  'refunds',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    paymentId: text('payment_id').notNull().references(() => payments.id),
    adjustmentId: text('adjustment_id').references(() => adjustments.id),
    amountPence: integer('amount_pence').notNull(),
    state: text('state').$type<'pending' | 'completed' | 'failed'>().notNull().default('pending'),
    squareRefundId: text('square_refund_id'),
    createdAt: createdAt(),
  },
  (t) => [index('refunds_payment_idx').on(t.paymentId)],
);

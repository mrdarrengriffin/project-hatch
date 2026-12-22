import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import { adjustments, orders } from '../orders/schema';
import { brands, tenants } from '../tenancy/schema';
import type { ProviderId } from '../../providers/payments/types';

/** `card_elsewhere`: a card taken at the window on a phone or another machine, recorded by staff (#1). */
export type Tender = 'card_terminal' | 'card_online' | 'card_elsewhere' | 'cash';
export type PaymentRowState = 'pending' | 'completed' | 'failed' | 'cancelled';

/**
 * Money taken for an order (design §5). Card state comes only from the provider (webhook, or Hatch asking it) or the simulator.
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
    /** Who took a card payment (D49): a payment provider, or the development simulator. Null for cash. */
    provider: text('provider').$type<ProviderId | 'simulator'>(),
    /** The provider's checkout (the request sent to the card machine) and, once paid, its payment. */
    providerCheckoutId: text('provider_checkout_id'),
    providerPaymentId: text('provider_payment_id'),
    deviceId: text('device_id'),
    collectedBy: text('collected_by'),
    /** What staff noted when recording a card taken elsewhere, e.g. the last digits or the app's receipt number. */
    reference: text('reference'),
    /** Last time Hatch asked the provider about a pending checkout (backup for a slow webhook). */
    checkedAt: timestamp('checked_at'),
    createdAt: createdAt(),
    completedAt: timestamp('completed_at'),
  },
  (t) => [index('payments_order_idx').on(t.orderId), index('payments_brand_idx').on(t.tenantId, t.brandId, t.createdAt)],
);

/** Money given back. Card refunds go through the payment's provider; cash refunds are recorded as cash out of the till. */
export const refunds = sqliteTable(
  'refunds',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    paymentId: text('payment_id').notNull().references(() => payments.id),
    adjustmentId: text('adjustment_id').references(() => adjustments.id),
    amountPence: integer('amount_pence').notNull(),
    /**
     * `requested`: recorded before the provider was asked (#49, A7); its id is the provider's idempotency key, so asking
     * again after a crash can't refund twice. `pending`: the provider accepted and is completing it.
     */
    state: text('state').$type<'requested' | 'pending' | 'completed' | 'failed'>().notNull().default('pending'),
    providerRefundId: text('provider_refund_id'),
    createdAt: createdAt(),
  },
  (t) => [index('refunds_payment_idx').on(t.paymentId)],
);

export type ConnectionStatus = 'connected' | 'revoked' | 'error';

/**
 * A brand's connection to its own payment account (D34, D49): one per provider and mode (live, test), by OAuth. Tokens are encrypted with the
 * server's key (never stored readable). `environment` sandbox = test mode, no real money.
 */
export const paymentConnections = sqliteTable(
  'payment_connections',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    provider: text('provider').$type<ProviderId>().notNull(),
    environment: text('environment').$type<'production' | 'sandbox'>().notNull(),
    merchantId: text('merchant_id').notNull(),
    businessName: text('business_name').notNull().default(''),
    locationId: text('location_id'),
    locationName: text('location_name'),
    /** The location's currency (GBP for UK sellers; Square's sandbox test account may be USD). */
    currency: text('currency').notNull().default('GBP'),
    accessToken: text('access_token').notNull(),
    /** Null for a sandbox token pasted from the developer dashboard (no refresh). */
    refreshToken: text('refresh_token'),
    expiresAt: timestamp('expires_at'),
    status: text('status').$type<ConnectionStatus>().notNull().default('connected'),
    lastError: text('last_error'),
    connectedBy: text('connected_by'),
    createdAt: createdAt(),
    refreshedAt: timestamp('refreshed_at'),
  },
  (t) => [uniqueIndex('payment_connections_brand_provider_env_idx').on(t.brandId, t.provider, t.environment), index('payment_connections_merchant_idx').on(t.provider, t.merchantId)],
);

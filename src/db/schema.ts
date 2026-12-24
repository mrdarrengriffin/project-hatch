/**
 * Every table, for Drizzle and drizzle-kit. Each module owns its tables in `src/modules/<module>/schema.ts`
 * (design §11); this file only gathers them. Relative imports only: drizzle-kit loads it without the `~/` alias.
 */
export * from '../modules/tenancy/schema';
export * from '../modules/staff/schema';
export * from '../modules/catalogue/schema';
export * from '../modules/inventory/schema';
export * from '../modules/sessions/schema';
export * from '../modules/devices/schema';
export * from '../modules/orders/schema';
export * from '../modules/alerts/schema';
export * from '../modules/payments/schema';
export * from '../modules/printing/schema';
export * from '../modules/settings/schema';
export * from '../modules/problems/schema';
export * from '../modules/ai/schema';
export * from '../modules/features/schema';
export * from '../modules/platform/schema';
export * from '../modules/billing/schema';
export * from '../modules/logs/schema';
export * from '../modules/issues/schema';
export * from '../modules/notifications/schema';
export * from '../modules/slots/schema';

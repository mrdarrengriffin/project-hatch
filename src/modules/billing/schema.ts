import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bool, createdAt, id, tenantId } from '../../db/columns';
import { tenants } from '../tenancy/schema';
import type { InvoiceStatus } from './rules';

/**
 * How Hatch charges a business (#26, D57, D62), set in the Console. No row, or `on` false: not billed (self-hosted
 * installs never are).
 */
export const billingAccounts = sqliteTable('billing_accounts', {
  tenantId: tenantId()
    .primaryKey()
    .references(() => tenants.id),
  on: bool('on', false),
  /** Share of takings, basis points. */
  feeBp: integer('fee_bp').notNull().default(0),
  /** A full month is topped up to this; null for none. */
  minimumPence: integer('minimum_pence'),
  /** First business date billed (YYYY-MM-DD): when the business went live (D56). */
  billFrom: text('bill_from').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

/** One month's invoice. Every figure, and who it's from and to, is copied in when it's issued. */
export const invoices = sqliteTable(
  'invoices',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    /** "HATCH-000042": one sequence across Hatch. */
    number: text('number').notNull().unique(),
    /** "2026-12". */
    period: text('period').notNull(),
    /** Business dates covered, inclusive. */
    fromDate: text('from_date').notNull(),
    toDate: text('to_date').notNull(),
    takingsPence: integer('takings_pence').notNull(),
    feeBp: integer('fee_bp').notNull(),
    feePence: integer('fee_pence').notNull(),
    minimumPence: integer('minimum_pence'),
    topUpPence: integer('top_up_pence').notNull(),
    vatBp: integer('vat_bp').notNull(),
    vatPence: integer('vat_pence').notNull(),
    totalPence: integer('total_pence').notNull(),
    status: text('status').$type<InvoiceStatus>().notNull().default('due'),
    issuedAt: integer('issued_at', { mode: 'timestamp_ms' }).notNull(),
    dueAt: integer('due_at', { mode: 'timestamp_ms' }).notNull(),
    paidAt: integer('paid_at', { mode: 'timestamp_ms' }),
    /** How it was paid or why it was voided, from the Console. */
    note: text('note').notNull().default(''),
    /** Hatch's name, address and VAT number, and the business's name, as printed. */
    seller: text('seller', { mode: 'json' }).$type<{ name: string; address: string; vatNumber: string }>().notNull(),
    buyerName: text('buyer_name').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('invoices_period_idx').on(t.tenantId, t.period).where(sql`${t.status} <> 'void'`), index('invoices_tenant_idx').on(t.tenantId, t.issuedAt)],
);

import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import type { Bitmap, PrintDocument } from '../../providers/printers/document';
import { devices } from '../devices/schema';
import { brands, tenants } from '../tenancy/schema';

export type PrintJobKind = 'receipt' | 'test' | 'claim';
/** `queued` → `sent` (the printer fetched it) → `printed`; `failed` after 3 attempts; `cancelled` by staff. */
export type PrintJobState = 'queued' | 'sent' | 'printed' | 'failed' | 'cancelled';

/**
 * Jobs waiting for a printer (design §7, D33). The document is stored printer-independent and rendered when the
 * printer fetches it, in the format and width that printer reports.
 */
export const printJobs = sqliteTable(
  'print_jobs',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    deviceId: text('device_id').notNull().references(() => devices.id),
    orderId: text('order_id'),
    kind: text('kind').$type<PrintJobKind>().notNull(),
    document: text('document', { mode: 'json' }).$type<PrintDocument>().notNull(),
    state: text('state').$type<PrintJobState>().notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    /** Last result the printer reported, e.g. "200 OK". */
    result: text('result'),
    createdAt: createdAt(),
    printedAt: timestamp('printed_at'),
  },
  (t) => [index('print_jobs_device_idx').on(t.deviceId, t.state)],
);

/**
 * The logo printed on receipts: the business's, or a brand's own (D33). Converted to black and white in the browser
 * when uploaded, at both paper widths (384 dots for 58 mm, 576 for 80 mm) so each prints sharp.
 */
export const receiptLogos = sqliteTable(
  'receipt_logos',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    /** Null: the whole business's logo. */
    brandId: text('brand_id').references(() => brands.id),
    narrow: text('narrow', { mode: 'json' }).$type<Bitmap>().notNull(),
    wide: text('wide', { mode: 'json' }).$type<Bitmap>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('receipt_logos_brand_idx').on(t.tenantId, t.brandId)],
);

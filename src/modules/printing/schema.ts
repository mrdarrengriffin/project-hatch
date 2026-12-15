import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import type { PrintDocument } from '../../providers/printers/document';
import { devices } from '../devices/schema';
import { tenants } from '../tenancy/schema';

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

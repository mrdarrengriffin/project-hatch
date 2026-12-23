import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import type { DeviceKind } from '../devices/schema';
import { brands, tenants } from '../tenancy/schema';
import type { AlertLevel, EndReason } from './rules';

/**
 * Something that went wrong with a device while the truck was trading, and when it was over (#45, D80). One row from
 * start to finish: the kitchen display shows it as it happens, the admin keeps it as a log for 30 days.
 */
export const notifications = sqliteTable(
  'notifications',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    /** The device may be removed later, so its kind and name are kept here. */
    deviceId: text('device_id').notNull(),
    deviceKind: text('device_kind').$type<DeviceKind>().notNull(),
    deviceName: text('device_name').notNull(),
    /** Which problem, without the parts that change ("battery #%"): one row at a time for each. */
    kind: text('kind').notNull(),
    level: text('level').$type<AlertLevel>().notNull(),
    /** "Out of paper". */
    what: text('what').notNull(),
    /** What it means and what to do. */
    detail: text('detail').notNull().default(''),
    startedAt: timestamp('started_at').notNull(),
    endedAt: timestamp('ended_at'),
    endReason: text('end_reason').$type<EndReason>(),
    /** Goes up when the same thing happens again within a few minutes, instead of a new row. */
    times: integer('times').notNull().default(1),
    /** When someone opened the notifications on any kitchen display. */
    kdsSeenAt: timestamp('kds_seen_at'),
    /** Cleared from the kitchen display; the admin still has it. */
    kdsClearedAt: timestamp('kds_cleared_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_tenant_idx').on(t.tenantId, t.createdAt),
    uniqueIndex('notifications_live_idx').on(t.deviceId, t.kind).where(sql`ended_at is null`),
  ],
);

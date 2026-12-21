import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bool, createdAt, id, tenantId, timestamp } from '../../db/columns';
import { tenants } from '../tenancy/schema';
import type { IssueArea, IssueSeverity, IssueStatus } from './rules';

/**
 * A problem staff reported from the admin or the kitchen display (#41), with what Hatch knew at the time: the page,
 * who sent it, the request (to find its logs) and the order it's about. The Console moves it from Received to Fixed,
 * and staff see where it has got to.
 */
export const issues = sqliteTable(
  'issues',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    /** Per business, from 1: quoted as R-<number>. */
    number: integer('number').notNull(),
    area: text('area').$type<IssueArea>().notNull(),
    severity: text('severity').$type<IssueSeverity>().notNull(),
    message: text('message').notNull(),
    orderId: text('order_id'),
    /** The order's number and name as reported, so the Console needn't look it up. */
    orderLabel: text('order_label'),
    photoKey: text('photo_key'),
    /** Where it was sent from: the page path, admin or kds, and who (a person or the screen). */
    page: text('page').notNull().default(''),
    source: text('source').notNull(),
    reporter: text('reporter').notNull().default(''),
    requestId: text('request_id'),
    /** Whether the reporter kept detailed logs on for the next hour. */
    detailedLogs: bool('detailed_logs', false),
    status: text('status').$type<IssueStatus>().notNull().default('received'),
    statusChangedAt: timestamp('status_changed_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('issues_tenant_number_idx').on(t.tenantId, t.number), index('issues_status_idx').on(t.status, t.createdAt)],
);

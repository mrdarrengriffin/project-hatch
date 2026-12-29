import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { id, tenantId, timestamp } from '../../db/columns';
import { brands, locations, tenants } from '../tenancy/schema';

export type SessionState = 'open' | 'paused' | 'closed';

/**
 * A brand trading at a location: opened, paused and closed from the KDS (design §6). Orders, the end-of-day
 * report and cash-up belong to it. One open (or paused) session per brand at a time.
 */
export const tradingSessions = sqliteTable(
  'trading_sessions',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    locationId: text('location_id').references(() => locations.id),
    businessDate: text('business_date').notNull(),
    state: text('state').$type<SessionState>().notNull().default('open'),
    /** While paused: when ordering resumes by itself (null = until someone resumes). */
    pausedUntil: timestamp('paused_until'),
    openedAt: timestamp('opened_at').notNull(),
    openedBy: text('opened_by'),
    closedAt: timestamp('closed_at'),
    closedBy: text('closed_by'),
    openingFloatPence: integer('opening_float_pence').notNull().default(0),
    countedCashPence: integer('counted_cash_pence'),
    notes: text('notes').notNull().default(''),
  },
  (t) => [
    index('trading_sessions_brand_idx').on(t.tenantId, t.brandId, t.state),
    // One live session per brand, even when two kiosks open it at once (#48, A9).
    uniqueIndex('trading_sessions_one_live_idx').on(t.brandId).where(sql`${t.state} <> 'closed'`),
  ],
);

export type SessionEventKind = 'opened' | 'paused' | 'resumed' | 'moved' | 'closed' | 'auto_opened' | 'auto_closed';

/** Opens, pauses, resumes and closes, with who did it: paused time and the audit trail come from here. */
export const sessionEvents = sqliteTable(
  'session_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tenantId: tenantId().references(() => tenants.id),
    sessionId: text('session_id').notNull().references(() => tradingSessions.id),
    kind: text('kind').$type<SessionEventKind>().notNull(),
    userId: text('user_id'),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('session_events_session_idx').on(t.sessionId)],
);

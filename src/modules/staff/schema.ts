import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bool, createdAt, id, timestamp } from '../../db/columns';
import { brands, tenants } from '../tenancy/schema';

/**
 * `owner`: everything. `manager`: adjustments, reports, stock, staff. `staff`: KDS, sold out, cash collected,
 * counts, comps. `platform`: runs the hosted service; not tied to a tenant (tenant_id is null).
 */
export type Role = 'owner' | 'manager' | 'staff' | 'platform';

export const users = sqliteTable(
  'users',
  {
    id: id(),
    tenantId: text('tenant_id').references(() => tenants.id),
    /** Stored lower-cased and trimmed. */
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role').$type<Role>().notNull(),
    passwordHash: text('password_hash').notNull(),
    /** Owners and managers: a short PIN that approves refunds on the KDS when the business asks for one (D43). */
    pinHash: text('pin_hash'),
    disabled: bool('disabled', false),
    createdAt: createdAt(),
    lastLoginAt: timestamp('last_login_at'),
  },
  (t) => [uniqueIndex('users_tenant_email_idx').on(t.tenantId, t.email)],
);

/** Limits a user to some brands; a user with no rows here can work for every brand. */
export const userBrands = sqliteTable(
  'user_brands',
  {
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    userId: text('user_id').notNull().references(() => users.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.brandId] })],
);

/** Failed sign-ins, for throttling guessing. Old rows are cleared by the cron job. */
export const loginFailures = sqliteTable(
  'login_failures',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** `<tenant id or "platform">:<email>` */
    subject: text('subject').notNull(),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('login_failures_subject_idx').on(t.subject, t.at)],
);

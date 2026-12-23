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
    /** `none$…` once they've turned their password off and sign in with a passkey only (D77). */
    passwordHash: text('password_hash').notNull(),
    /** Owners and managers: a short PIN that approves refunds on the KDS when the business asks for one (D43). */
    pinHash: text('pin_hash'),
    disabled: bool('disabled', false),
    createdAt: createdAt(),
    lastLoginAt: timestamp('last_login_at'),
    /** Goes up when the password changes: sessions started before then no longer count (#48). */
    sessionEpoch: integer('session_epoch').notNull().default(0),
    /** When they last marked the admin's notifications as read (#45). */
    notificationsSeenAt: timestamp('notifications_seen_at'),
  },
  (t) => [uniqueIndex('users_tenant_email_idx').on(t.tenantId, t.email)],
);

/**
 * Passkeys (D77): a way to sign in that lives on the person's phone, computer or password manager. Only its public key
 * is here, which is no use to a thief. Each works at one address (`host`), so a new domain needs new ones.
 */
export const passkeys = sqliteTable(
  'passkeys',
  {
    id: id(),
    /** The person's business; null for a platform user, like `users`. */
    tenantId: text('tenant_id').references(() => tenants.id),
    userId: text('user_id').notNull().references(() => users.id),
    host: text('host').notNull(),
    /** What the browser calls it (base64url). */
    credentialId: text('credential_id').notNull(),
    /** SPKI, base64url. */
    publicKey: text('public_key').notNull(),
    /** COSE number: -7 (ES256) or -257 (RS256). */
    algorithm: integer('algorithm').notNull(),
    signCount: integer('sign_count').notNull().default(0),
    name: text('name').notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at'),
  },
  (t) => [uniqueIndex('passkeys_credential_idx').on(t.credentialId), index('passkeys_user_idx').on(t.userId)],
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

/**
 * A link that lets someone set their password and join a business (issue #12: the Console invites each new owner).
 * Only a hash of the token is kept; the link is shown once, when it is made.
 */
export const invites = sqliteTable(
  'invites',
  {
    id: id(),
    tenantId: text('tenant_id').notNull().references(() => tenants.id),
    /** Stored lower-cased and trimmed. */
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role').$type<Exclude<Role, 'platform'>>().notNull(),
    /** SHA-256 of the token, base64url. */
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    acceptedAt: timestamp('accepted_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('invites_token_idx').on(t.tokenHash), index('invites_tenant_idx').on(t.tenantId)],
);

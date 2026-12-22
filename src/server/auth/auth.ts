import { and, count, eq, gt, isNull, lt, sql, type SQL } from 'drizzle-orm';
import type { AstroSession } from 'astro';
import { loginFailures, users, type Role } from '~/db/schema';
import type { Db } from '~/server/db';
import { decoyHash, hashPassword, verifyPassword } from '~/server/auth/password';
import { supportIsOpen } from '~/modules/console/support-rules';
import { permissionsFor, type Permission, type RolePermissions } from '~/modules/staff/permissions';

export type User = typeof users.$inferSelect;
/** What pages and actions see as `locals.user`: who, and what they may do here (D43). */
export type SessionUser = Pick<User, 'id' | 'name' | 'email' | 'role' | 'tenantId'> & {
  can: Permission[];
  /** A platform user in a business's admin from the Console (issue #12). */
  supporting?: true;
};

/** Wrong passwords for one email from one address before it waits (#52): a stranger elsewhere can't lock you out. */
export const MAX_FAILURES = 10;
/** Wrong passwords from one address, any email, before it waits: one address can't try account after account. */
export const MAX_ADDRESS_FAILURES = 50;
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function failureSubject(tenantId: string, email: string, address: string) {
  return `${tenantId}:${email}:${address}`;
}
const addressSubject = (address: string) => `address:${address}`;

export type AuthResult = { ok: true; user: User } | { ok: false; reason: 'invalid' | 'locked' };

/**
 * Checks an email and password for a sign-in on this tenant's subdomain: the tenant's own users only. Platform users
 * come in from the Console (issue #12). Unknown emails still cost a full hash so timing
 * doesn't reveal them.
 */
export async function authenticate(db: Db, tenantId: string, rawEmail: string, password: string, address = 'unknown'): Promise<AuthResult> {
  const email = normaliseEmail(rawEmail);
  return checkPassword(db, failureSubject(tenantId, email, address), address, password, and(eq(users.email, email), eq(users.tenantId, tenantId)));
}

/** Sign-in to the Console (issue #12): platform users only. */
export async function authenticatePlatform(db: Db, rawEmail: string, password: string, address = 'unknown'): Promise<AuthResult> {
  const email = normaliseEmail(rawEmail);
  return checkPassword(db, failureSubject('platform', email, address), address, password, and(
    eq(users.email, email),
    isNull(users.tenantId),
    eq(users.role, 'platform'),
  ));
}

/** Wrong passwords for a subject in the last FAILURE_WINDOW_MS. */
async function recentFailures(db: Db, subject: string, now: number): Promise<number> {
  const [recent] = await db
    .select({ n: count() })
    .from(loginFailures)
    .where(and(eq(loginFailures.subject, subject), gt(loginFailures.at, new Date(now - FAILURE_WINDOW_MS))));
  return recent?.n ?? 0;
}

/**
 * Throttled by email and address together, and by address alone (#52, agreed in #25 question 11): someone guessing
 * from elsewhere locks only themselves out, never the owner.
 */
async function checkPassword(db: Db, subject: string, address: string, password: string, who: SQL | undefined): Promise<AuthResult> {
  const now = Date.now();
  const [mine, fromAddress] = await Promise.all([recentFailures(db, subject, now), recentFailures(db, addressSubject(address), now)]);
  if (mine >= MAX_FAILURES || fromAddress >= MAX_ADDRESS_FAILURES) return { ok: false, reason: 'locked' };

  const user = await db.query.users.findFirst({ where: who });

  const valid = await verifyPassword(password, user?.passwordHash ?? (await decoyHash()));
  if (!user || !valid || user.disabled) {
    await db.insert(loginFailures).values([
      { subject, at: new Date(now) },
      { subject: addressSubject(address), at: new Date(now) },
    ]);
    return { ok: false, reason: 'invalid' };
  }

  await db.batch([
    db.delete(loginFailures).where(eq(loginFailures.subject, subject)),
    db.update(users).set({ lastLoginAt: new Date(now) }).where(eq(users.id, user.id)),
  ]);
  return { ok: true, user };
}

/**
 * Sign this user in on this session: a new session id (no session fixation) and their session epoch, so a later
 * password change ends this session (#48).
 */
export async function startSession(session: AstroSession | undefined, db: Db, userId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { sessionEpoch: true } });
  await session?.regenerate();
  session?.set('userId', userId);
  session?.set('epoch', u?.sessionEpoch ?? 0);
}

/** A new password: every session this user started before now ends. Returns the new epoch. */
export async function endOtherSessions(db: Db, userId: string): Promise<number> {
  const [row] = await db.update(users).set({ sessionEpoch: sql`${users.sessionEpoch} + 1` }).where(eq(users.id, userId)).returning({ epoch: users.sessionEpoch });
  return row?.epoch ?? 0;
}

/** Whether a session's epoch is the user's current one (sessions from before epochs read as 0). */
const epochMatches = (user: User, epoch: number | undefined) => user.sessionEpoch === (epoch ?? 0);

/**
 * The signed-in user for this request, or null if the session's user is gone, disabled or from another truck. A
 * platform user counts only during a support visit to this business opened from the Console (issue #12). `chosen` is what the business
 * lets managers and staff do (its Staff and access settings).
 */
export async function loadSessionUser(
  db: Db,
  tenantId: string,
  userId: string,
  chosen: () => Promise<Record<'manager' | 'staff', RolePermissions>>,
  support?: { tenantId?: string; since?: number },
  epoch?: number,
): Promise<SessionUser | null> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user || user.disabled || !epochMatches(user, epoch)) return null;
  if (user.role === 'platform') {
    if (support?.tenantId !== tenantId || !supportIsOpen(support.since)) return null;
  } else if (user.tenantId !== tenantId) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
    can: permissionsFor(user.role, await chosen()),
    ...(user.role === 'platform' && { supporting: true as const }),
  };
}

/** The signed-in Console user, or null if the session's user is gone, disabled or not a platform user. */
export async function loadPlatformUser(db: Db, userId: string, epoch?: number): Promise<SessionUser | null> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user || user.disabled || !epochMatches(user, epoch) || user.role !== 'platform' || user.tenantId !== null) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, tenantId: null, can: [] };
}

export async function createUser(
  db: Db,
  input: { tenantId: string | null; email: string; name: string; role: Role; password: string },
): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({
      tenantId: input.tenantId,
      email: normaliseEmail(input.email),
      name: input.name.trim(),
      role: input.role,
      passwordHash: await hashPassword(input.password),
    })
    .returning();
  return user!;
}

/** Cron housekeeping. */
export async function purgeOldLoginFailures(db: Db, now = Date.now()) {
  await db.delete(loginFailures).where(lt(loginFailures.at, new Date(now - 24 * 60 * 60 * 1000)));
}

import { and, count, eq, gt, isNull, lt, type SQL } from 'drizzle-orm';
import { loginFailures, users, type Role } from '~/db/schema';
import type { Db } from '~/server/db';
import { decoyHash, hashPassword, verifyPassword } from '~/server/auth/password';
import { openVisit } from '~/modules/console/support';
import { permissionsFor, type Permission, type RolePermissions } from '~/modules/staff/permissions';

export type User = typeof users.$inferSelect;
/** What pages and actions see as `locals.user`: who, and what they may do here (D43). */
export type SessionUser = Pick<User, 'id' | 'name' | 'email' | 'role' | 'tenantId'> & {
  can: Permission[];
  /** Set when a platform user is in a business's admin from the Console (issue #12): changes are logged. */
  supportVisitId?: string;
};

export const MAX_FAILURES = 10;
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function failureSubject(tenantId: string, email: string) {
  return `${tenantId}:${email}`;
}

export type AuthResult = { ok: true; user: User } | { ok: false; reason: 'invalid' | 'locked' };

/**
 * Checks an email and password for a sign-in on this tenant's subdomain: the tenant's own users only. Platform users
 * come in from the Console as a logged support visit (issue #12). Unknown emails still cost a full hash so timing
 * doesn't reveal them.
 */
export async function authenticate(db: Db, tenantId: string, rawEmail: string, password: string): Promise<AuthResult> {
  const email = normaliseEmail(rawEmail);
  return checkPassword(db, failureSubject(tenantId, email), password, and(eq(users.email, email), eq(users.tenantId, tenantId)));
}

/** Sign-in to the Console (issue #12): platform users only. */
export async function authenticatePlatform(db: Db, rawEmail: string, password: string): Promise<AuthResult> {
  const email = normaliseEmail(rawEmail);
  return checkPassword(db, failureSubject('platform', email), password, and(
    eq(users.email, email),
    isNull(users.tenantId),
    eq(users.role, 'platform'),
  ));
}

async function checkPassword(db: Db, subject: string, password: string, who: SQL | undefined): Promise<AuthResult> {
  const now = Date.now();
  const [recent] = await db
    .select({ n: count() })
    .from(loginFailures)
    .where(and(eq(loginFailures.subject, subject), gt(loginFailures.at, new Date(now - FAILURE_WINDOW_MS))));
  if ((recent?.n ?? 0) >= MAX_FAILURES) return { ok: false, reason: 'locked' };

  const user = await db.query.users.findFirst({ where: who });

  const valid = await verifyPassword(password, user?.passwordHash ?? (await decoyHash()));
  if (!user || !valid || user.disabled) {
    await db.insert(loginFailures).values({ subject, at: new Date(now) });
    return { ok: false, reason: 'invalid' };
  }

  await db.batch([
    db.delete(loginFailures).where(eq(loginFailures.subject, subject)),
    db.update(users).set({ lastLoginAt: new Date(now) }).where(eq(users.id, user.id)),
  ]);
  return { ok: true, user };
}

/**
 * The signed-in user for this request, or null if the session's user is gone, disabled or from another truck. A
 * platform user counts only during an open support visit to this business (issue #12). `chosen` is what the business
 * lets managers and staff do (its Staff and access settings).
 */
export async function loadSessionUser(
  db: Db,
  tenantId: string,
  userId: string,
  chosen: () => Promise<Record<'manager' | 'staff', RolePermissions>>,
  supportVisitId?: string,
): Promise<SessionUser | null> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user || user.disabled) return null;
  if (user.role === 'platform') {
    if (!supportVisitId || !(await openVisit(db, supportVisitId, tenantId, user.id))) return null;
  } else if (user.tenantId !== tenantId) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
    can: permissionsFor(user.role, await chosen()),
    ...(user.role === 'platform' && { supportVisitId }),
  };
}

/** The signed-in Console user, or null if the session's user is gone, disabled or not a platform user. */
export async function loadPlatformUser(db: Db, userId: string): Promise<SessionUser | null> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user || user.disabled || user.role !== 'platform' || user.tenantId !== null) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, tenantId: null, can: [] };
}

export async function countTenantUsers(db: Db, tenantId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(eq(users.tenantId, tenantId));
  return row?.n ?? 0;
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

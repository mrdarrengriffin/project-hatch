import { and, eq, isNull, lt, sql, type SQL } from 'drizzle-orm';
import type { AstroSession } from 'astro';
import { loginFailures, users, type Role } from '~/db/schema';
import type { Db } from '~/server/db';
import { hmacBase64, safeEqual } from '~/server/crypto';
import { clearAttempts, countAttempt } from '~/server/auth/attempts';
import { decoyHash, hashPassword, hasPassword, verifyPassword } from '~/server/auth/password';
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
/** Wrong passwords for one account from everywhere together, on browsers its person hasn't used before (D75). */
export const MAX_ACCOUNT_FAILURES = 100;
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Who is signing in: their address (`clientAddress`) and what their browser's `KNOWN_BROWSER_COOKIE` says. */
export interface Caller {
  address: string;
  known?: string;
}

export type AuthResult = { ok: true; user: User } | { ok: false; reason: 'invalid' | 'locked' };

/**
 * Checks an email and password for a sign-in on this tenant's subdomain: the tenant's own users only. Platform users
 * come in from the Console (issue #12). Unknown emails still cost a full hash so timing
 * doesn't reveal them.
 */
export async function authenticate(db: Db, tenantId: string, rawEmail: string, password: string, from: Caller): Promise<AuthResult> {
  const email = normaliseEmail(rawEmail);
  return checkPassword(db, `${tenantId}:${email}`, from, password, and(eq(users.email, email), eq(users.tenantId, tenantId)));
}

/** Sign-in to the Console (issue #12): platform users only. */
export async function authenticatePlatform(db: Db, rawEmail: string, password: string, from: Caller): Promise<AuthResult> {
  const email = normaliseEmail(rawEmail);
  return checkPassword(db, `platform:${email}`, from, password, and(
    eq(users.email, email),
    isNull(users.tenantId),
    eq(users.role, 'platform'),
  ));
}

/**
 * A browser this person has signed in on before (D75): kept in its cookie, so a flood of guesses at their account from
 * elsewhere never locks them out there. Made from the stored password hash, so a new password ends it.
 */
export const KNOWN_BROWSER_COOKIE = 'known-browser';
export const KNOWN_BROWSER_SECONDS = 365 * 24 * 60 * 60;
export function knownBrowserToken(user: Pick<User, 'id' | 'passwordHash'>): Promise<string> {
  return hmacBase64(user.passwordHash, `known-browser:${user.id}`);
}

/**
 * Throttled by email and address together, and by address alone (#52, agreed in #25 question 11): someone guessing
 * from elsewhere locks only themselves out, never the owner. A ceiling per account stops guesses spread over many
 * addresses; a browser its person has used before isn't held by it (D75).
 */
async function checkPassword(db: Db, account: string, from: Caller, password: string, who: SQL | undefined): Promise<AuthResult> {
  const user = await db.query.users.findFirst({ where: who });
  const known = !!user?.passwordHash && !!from.known && safeEqual(from.known, await knownBrowserToken(user));
  const mine = `${account}:${from.address}`;
  const attempt = await countAttempt(
    db,
    [
      { subject: mine, max: MAX_FAILURES },
      { subject: `address:${from.address}`, max: MAX_ADDRESS_FAILURES },
      ...(known ? [] : [{ subject: `account:${account}`, max: MAX_ACCOUNT_FAILURES }]),
    ],
    FAILURE_WINDOW_MS,
  );
  if (!attempt) return { ok: false, reason: 'locked' };

  // No such person, or one who signs in with a passkey only: as slow as a wrong password, so neither shows.
  const real = !!user && hasPassword(user.passwordHash);
  const valid = (await verifyPassword(password, real ? user.passwordHash : await decoyHash())) && real;
  if (!user || !valid || user.disabled) return { ok: false, reason: 'invalid' };

  await attempt.forgive();
  await db.batch([clearAttempts(db, mine), db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id))]);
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
  session?.set('signedInAt', Date.now());
}

/** Changing how you sign in needs a sign-in this recent (D77), so an unlocked laptop isn't enough to take an account. */
const LATELY_MS = 15 * 60 * 1000;
/** The Console asks again after a working day (D77): it reaches every business. */
export const CONSOLE_SESSION_MS = 12 * 60 * 60 * 1000;
export async function signedInLately(session: AstroSession | undefined, within = LATELY_MS): Promise<boolean> {
  const at = await session?.get('signedInAt');
  return typeof at === 'number' && Date.now() - at < within;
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

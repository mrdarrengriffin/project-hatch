import { and, eq, gt, isNull } from 'drizzle-orm';
import { invites, users } from '~/db/schema';
import { createUser, endOtherSessions, normaliseEmail, type User } from '~/server/auth/auth';
import { hashPassword } from '~/server/auth/password';
import { removeAllPasskeys } from '~/modules/passkeys/service';
import { randomToken, tokenHash } from '~/server/crypto';
import type { Db } from '~/server/db';
import { AppError } from '~/server/errors';

export type Invite = typeof invites.$inferSelect;

/** How long an invite link works. */
export const INVITE_DAYS = 7;

/** The welcome page's address on the business's own subdomain. */
export function inviteLink(businessOrigin: string, token: string): string {
  return `${businessOrigin}/welcome?token=${encodeURIComponent(token)}`;
}

/** A new owner invite for this business, and its token (shown once, never stored). */
export async function newOwnerInvite(
  tenantId: string,
  input: { name: string; email: string },
  now = Date.now(),
): Promise<{ token: string; row: typeof invites.$inferInsert }> {
  const token = randomToken();
  const row = {
    tenantId,
    email: normaliseEmail(input.email),
    name: input.name.trim(),
    role: 'owner' as const,
    tokenHash: await tokenHash(token),
    expiresAt: new Date(now + INVITE_DAYS * 24 * 60 * 60 * 1000),
  };
  return { token, row };
}

/** Earlier unused invites for this email at this business: deleted when a new one is made, so only the newest works. */
export function retireInvites(db: Db, tenantId: string, email: string) {
  return db.delete(invites).where(and(eq(invites.tenantId, tenantId), eq(invites.email, normaliseEmail(email)), isNull(invites.acceptedAt)));
}

/** The unused, unexpired invite this token opens at this business, or null. */
export async function findInvite(db: Db, tenantId: string, token: string, now = Date.now()): Promise<Invite | null> {
  if (!token) return null;
  const invite = await db.query.invites.findFirst({
    where: and(
      eq(invites.tenantId, tenantId),
      eq(invites.tokenHash, await tokenHash(token)),
      isNull(invites.acceptedAt),
      gt(invites.expiresAt, new Date(now)),
    ),
  });
  return invite ?? null;
}

/** Invites at a business still waiting to be used (Console). */
export async function pendingInvites(db: Db, tenantId: string, now = Date.now()): Promise<Invite[]> {
  return db
    .select()
    .from(invites)
    .where(and(eq(invites.tenantId, tenantId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date(now))));
}

/**
 * Sets the password and makes the account; the invite can't be used again. For an owner who already has one it's a way
 * back in (a lost phone, a forgotten password; D77): a new password, no passkeys, signed out everywhere.
 */
export async function acceptInvite(db: Db, invite: Invite, input: { name: string; password: string }): Promise<User> {
  const taken = await db.query.users.findFirst({ where: and(eq(users.tenantId, invite.tenantId), eq(users.email, invite.email)) });
  if (taken?.role === 'owner' && !taken.disabled) {
    await db.batch([
      db.update(users).set({ name: input.name, passwordHash: await hashPassword(input.password) }).where(eq(users.id, taken.id)),
      removeAllPasskeys(db, taken.id),
      db.update(invites).set({ acceptedAt: new Date() }).where(eq(invites.id, invite.id)),
    ]);
    await endOtherSessions(db, taken.id);
    return taken;
  }
  if (taken) throw new AppError('There is already an account with this email. Sign in instead.', 'conflict');
  const user = await createUser(db, { tenantId: invite.tenantId, email: invite.email, name: input.name, role: invite.role, password: input.password });
  await db.update(invites).set({ acceptedAt: new Date() }).where(eq(invites.id, invite.id));
  return user;
}

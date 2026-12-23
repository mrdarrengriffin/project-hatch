import { eq } from 'drizzle-orm';
import { users } from '~/db/schema';
import { authenticate, authenticatePlatform, knownBrowserToken, type User } from '~/server/auth/auth';
import { hashPassword, hasPassword, noPassword } from '~/server/auth/password';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { log } from '~/server/log';
import { listPasskeys } from './service';

/**
 * How someone signs in, changed by themselves (D77): their passkeys and their password. The same on a business's
 * "Your account" and the Console's. Anything here signs them out everywhere else.
 */

export async function own(db: Db, userId: string): Promise<User> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) throw notFound('Account');
  return user;
}

/** The current password is checked like a sign-in, so guesses here run out too, without locking out their real sign-in. */
export async function changeOwnPassword(db: Db, userId: string, current: string, password: string, lately: boolean): Promise<void> {
  const user = await own(db, userId);
  if (hasPassword(user.passwordHash)) {
    const from = { address: `account:${userId}`, known: await knownBrowserToken(user) };
    const check = user.tenantId ? await authenticate(db, user.tenantId, user.email, current, from) : await authenticatePlatform(db, user.email, current, from);
    if (!check.ok && check.reason === 'locked') throw new AppError('Too many attempts. Please wait 15 minutes and try again.', 'forbidden');
    if (!check.ok) throw new AppError('That isn’t your current password.', 'invalid');
  } else if (!lately) throw new AppError('Please sign in again first.', 'forbidden');
  await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, userId));
}

/** Passkey only from now on: there's no password left to guess, steal or reuse. Needs a passkey that works here. */
export async function turnOffPassword(db: Db, userId: string, host: string): Promise<void> {
  if (!(await listPasskeys(db, userId)).some((p) => p.host === host)) throw new AppError('Add a passkey first.', 'conflict');
  await db.update(users).set({ passwordHash: noPassword() }).where(eq(users.id, userId));
  log.info('Password turned off', { userId });
}

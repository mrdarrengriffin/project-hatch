import { env } from 'cloudflare:workers';
import { and, asc, count, eq, isNull } from 'drizzle-orm';
import { passkeys, users } from '~/db/schema';
import type { Db } from '~/server/db';
import type { User } from '~/server/auth/auth';
import { randomToken } from '~/server/crypto';
import { AppError, notFound } from '~/server/errors';
import { log } from '~/server/log';
import { challengeOf, checkNewPasskey, checkPasskeyAnswer, PasskeyRefused, type Asked, type NewPasskey, type PasskeyAnswer } from './webauthn';

/**
 * Signing in with a passkey instead of a password (D77), for a business's people on its own address and for platform
 * users on the Console. A passkey belongs to one address, so `host` is part of every look-up.
 */

export type Passkey = typeof passkeys.$inferSelect;
export const MAX_PASSKEYS = 10;

/** Where this is happening: the address in the browser, and the business (null on the Console). */
export interface Place {
  url: URL;
  tenantId: string | null;
}

// ---------- Challenges ----------

const CHALLENGE_SECONDS = 300;
const challengeKey = (challenge: string) => `passkey-challenge:${challenge}`;
/** What a challenge was made for: signing in (nobody yet), or adding a passkey to this person. */
type Purpose = { host: string; userId: string | null };

/** A one-time number for the passkey to sign, good for five minutes, here, for this. */
export async function newChallenge(place: Place, userId: string | null): Promise<string> {
  const challenge = randomToken();
  await env.SESSION.put(challengeKey(challenge), JSON.stringify({ host: place.url.host, userId } satisfies Purpose), { expirationTtl: CHALLENGE_SECONDS });
  return challenge;
}

async function useChallenge(clientData: string, place: Place, userId: string | null): Promise<Asked> {
  const challenge = challengeOf(clientData);
  const key = challenge && /^[\w-]{43}$/.test(challenge) ? challengeKey(challenge) : null;
  const made = key ? await env.SESSION.get<Purpose>(key, 'json') : null;
  if (key && made) await env.SESSION.delete(key);
  if (!challenge || !made || made.host !== place.url.host || made.userId !== userId) throw new AppError('That took too long. Please try again.', 'invalid');
  return { challenge, origin: place.url.origin, host: place.url.hostname };
}

// ---------- A person's passkeys ----------

export function listPasskeys(db: Db, userId: string): Promise<Passkey[]> {
  return db.select().from(passkeys).where(eq(passkeys.userId, userId)).orderBy(asc(passkeys.createdAt));
}

/** How many passkeys each of these people has: for the owner's list. */
export async function passkeyCounts(db: Db, tenantId: string): Promise<Map<string, number>> {
  const rows = await db.select({ userId: passkeys.userId, n: count() }).from(passkeys).where(eq(passkeys.tenantId, tenantId)).groupBy(passkeys.userId);
  return new Map(rows.map((r) => [r.userId, r.n]));
}

export async function addPasskey(db: Db, place: Place, userId: string, sent: NewPasskey & { name: string }): Promise<void> {
  const asked = await useChallenge(sent.clientData, place, userId);
  if ((await listPasskeys(db, userId)).length >= MAX_PASSKEYS) throw new AppError('That’s as many passkeys as one person can have. Remove one first.', 'conflict');
  const { signCount } = await checked(() => checkNewPasskey(sent, asked));
  const [row] = await db
    .insert(passkeys)
    .values({ tenantId: place.tenantId, userId, host: asked.host, credentialId: sent.id, publicKey: sent.publicKey, algorithm: sent.algorithm, signCount, name: sent.name.trim().slice(0, 40) || 'Passkey' })
    .onConflictDoNothing()
    .returning({ id: passkeys.id });
  if (!row) throw new AppError('That passkey is already added.', 'conflict');
  log.info('Passkey added', { userId });
}

/** Take one away. Not the last one of somebody with no password: they could never get back in. */
export async function removePasskey(db: Db, user: Pick<User, 'id'>, passkeyId: string, hasPassword: boolean, host: string): Promise<void> {
  const mine = await listPasskeys(db, user.id);
  if (!mine.some((p) => p.id === passkeyId)) throw notFound('Passkey');
  if (!hasPassword && !mine.some((p) => p.id !== passkeyId && p.host === host)) throw new AppError('That’s your only way to sign in. Add another passkey or set a password first.', 'conflict');
  await db.delete(passkeys).where(and(eq(passkeys.id, passkeyId), eq(passkeys.userId, user.id)));
  log.info('Passkey removed', { userId: user.id });
}

export const removeAllPasskeys = (db: Db, userId: string) => db.delete(passkeys).where(eq(passkeys.userId, userId));

// ---------- Signing in ----------

/** Who this passkey signs in, here. Every refusal reads the same. */
export async function signInWithPasskey(db: Db, place: Place, sent: PasskeyAnswer): Promise<User> {
  const asked = await useChallenge(sent.clientData, place, null);
  const refused = new AppError('That passkey doesn’t work here. Try another, or use your password.', 'invalid');
  const [found] = await db
    .select({ passkey: passkeys, user: users })
    .from(passkeys)
    .innerJoin(users, eq(users.id, passkeys.userId))
    .where(and(eq(passkeys.credentialId, sent.id), eq(passkeys.host, asked.host), place.tenantId ? eq(users.tenantId, place.tenantId) : and(isNull(users.tenantId), eq(users.role, 'platform'))));
  if (!found || found.user.disabled) throw refused;
  const { signCount } = await checked(() => checkPasskeyAnswer(sent, asked, found.passkey), refused);
  const now = new Date();
  await db.batch([
    db.update(passkeys).set({ signCount, lastUsedAt: now }).where(eq(passkeys.id, found.passkey.id)),
    db.update(users).set({ lastLoginAt: now }).where(eq(users.id, found.user.id)),
  ]);
  return found.user;
}

/** Anything wrong with what was sent, unreadable included, is one plain refusal; the reason goes to the log. */
async function checked<T>(check: () => Promise<T>, refused = new AppError('That passkey couldn’t be added. Please try again.', 'invalid')): Promise<T> {
  try {
    return await check();
  } catch (e) {
    log.warn('Passkey refused', { reason: e instanceof PasskeyRefused ? e.message : 'unreadable' });
    throw refused;
  }
}

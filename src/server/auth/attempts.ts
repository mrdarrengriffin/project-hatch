import { and, count, eq, gt, inArray } from 'drizzle-orm';
import { loginFailures } from '~/db/schema';
import type { Db } from '~/server/db';

/** At most `max` wrong guesses against one thing (an account from one address, a KDS's PIN) in the window. */
export interface AttemptLimit {
  subject: string;
  max: number;
}

/**
 * Counts one guess against each limit **before** it is checked (D75), so guesses sent together can't all slip past the
 * count. Null when any limit is already used up: refuse without checking, and the refused guess isn't counted. Otherwise
 * call `forgive` if the guess was right; a wrong one stays counted.
 */
export async function countAttempt(db: Db, limits: AttemptLimit[], windowMs: number): Promise<{ forgive: () => Promise<void> } | null> {
  const now = Date.now();
  const subjects = limits.map((l) => l.subject);
  // One batch is one transaction: every guess sees the ones before it.
  const [mine, recent] = await db.batch([
    db.insert(loginFailures).values(subjects.map((subject) => ({ subject, at: new Date(now) }))).returning({ id: loginFailures.id }),
    db
      .select({ subject: loginFailures.subject, n: count() })
      .from(loginFailures)
      .where(and(inArray(loginFailures.subject, subjects), gt(loginFailures.at, new Date(now - windowMs))))
      .groupBy(loginFailures.subject),
  ]);
  const forgive = async () => {
    await db.delete(loginFailures).where(inArray(loginFailures.id, mine.map((r) => r.id)));
  };
  const used = new Map(recent.map((r) => [r.subject, r.n]));
  if (limits.some((l) => (used.get(l.subject) ?? 0) > l.max)) {
    await forgive();
    return null;
  }
  return { forgive };
}

/** Forget every wrong guess against this: the right one was given. */
export const clearAttempts = (db: Db, subject: string) => db.delete(loginFailures).where(eq(loginFailures.subject, subject));

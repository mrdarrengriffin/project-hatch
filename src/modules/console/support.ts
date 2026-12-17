import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { supportChanges, supportVisits, users } from '~/db/schema';
import { randomToken, tokenHash } from '~/server/crypto';
import type { Db } from '~/server/db';
import { HANDOFF_SECONDS, visitIsOpen } from './visits';

/**
 * Support access (issue #12, D46): a platform user opens a business's admin from the Console. Every visit and every
 * change made during it is recorded; the Console lists them on the business's page.
 */
export type SupportVisit = typeof supportVisits.$inferSelect;

/** A new visit waiting to start, and its one-time token for the hand-over link (valid {@link HANDOFF_SECONDS}). */
export async function newSupportVisit(db: Db, tenantId: string, userId: string, now = Date.now()): Promise<string> {
  const token = randomToken();
  await db.insert(supportVisits).values({
    tenantId,
    userId,
    tokenHash: await tokenHash(token),
    tokenExpiresAt: new Date(now + HANDOFF_SECONDS * 1000),
  });
  return token;
}

/**
 * Swaps a hand-over token for a started visit at this business, or null if it is wrong, used or too old. One
 * conditional update, so the token works once even if the link is opened twice at the same moment.
 */
export async function enterSupportVisit(db: Db, tenantId: string, token: string, now = Date.now()): Promise<SupportVisit | null> {
  if (!token) return null;
  const [visit] = await db
    .update(supportVisits)
    .set({ startedAt: new Date(now), tokenHash: null })
    .where(
      and(
        eq(supportVisits.tenantId, tenantId),
        eq(supportVisits.tokenHash, await tokenHash(token)),
        isNull(supportVisits.startedAt),
        gt(supportVisits.tokenExpiresAt, new Date(now)),
      ),
    )
    .returning();
  return visit ?? null;
}

/** The visit, if it is still open for this platform user at this business. */
export async function openVisit(db: Db, visitId: string, tenantId: string, userId: string, now = Date.now()): Promise<SupportVisit | null> {
  const visit = await db.query.supportVisits.findFirst({
    where: and(eq(supportVisits.id, visitId), eq(supportVisits.tenantId, tenantId), eq(supportVisits.userId, userId)),
  });
  return visit && visitIsOpen(visit, now) ? visit : null;
}

export async function endSupportVisit(db: Db, visitId: string, now = Date.now()): Promise<void> {
  await db
    .update(supportVisits)
    .set({ endedAt: new Date(now) })
    .where(and(eq(supportVisits.id, visitId), isNull(supportVisits.endedAt)));
}

export async function recordSupportChange(db: Db, visitId: string, what: string): Promise<void> {
  await db.insert(supportChanges).values({ visitId, what: what.slice(0, 200) });
}

export interface VisitWithChanges extends SupportVisit {
  userName: string;
  changes: { what: string; at: Date }[];
}

/** A business's latest support visits, newest first, with who visited and what they changed (Console). */
export async function listSupportVisits(db: Db, tenantId: string, limit = 20): Promise<VisitWithChanges[]> {
  const visits = await db
    .select({ visit: supportVisits, userName: users.name })
    .from(supportVisits)
    .innerJoin(users, eq(users.id, supportVisits.userId))
    .where(eq(supportVisits.tenantId, tenantId))
    .orderBy(desc(supportVisits.createdAt))
    .limit(limit);
  if (!visits.length) return [];
  const changes = await db
    .select()
    .from(supportChanges)
    .where(inArray(supportChanges.visitId, visits.map((v) => v.visit.id)))
    .orderBy(supportChanges.at);
  return visits.map(({ visit, userName }) => ({
    ...visit,
    userName,
    changes: changes.filter((c) => c.visitId === visit.id).map(({ what, at }) => ({ what, at })),
  }));
}

import { and, count, desc, eq, gt, isNotNull, lt, type SQL } from 'drizzle-orm';
import { problems, type ProblemSource } from '~/db/schema';
import type { Db } from '~/server/db';
import { currentRequestId, log } from '~/server/log';

export type Problem = typeof problems.$inferSelect;

/** How long problems are kept (cron clears older ones). */
export const KEEP_PROBLEMS_DAYS = 30;

/** An error as one short line: its message, without the stack. */
export function errorText(err: unknown): string {
  if (err === undefined || err === null) return '';
  const text = err instanceof Error ? err.message || err.name : typeof err === 'string' ? err : JSON.stringify(err);
  return (text ?? '').slice(0, 500);
}

/**
 * Logs a problem (an error line, #41) and keeps it for the Console's health board (issue #12). Never throws: it is
 * called from places that are already handling a failure.
 */
export async function reportProblem(db: Db, tenantId: string | null, source: ProblemSource, message: string, err?: unknown): Promise<void> {
  log.error(`${source}: ${message}`, err, { problem: source });
  try {
    await db.insert(problems).values({ tenantId, source, message: message.slice(0, 300), detail: errorText(err), requestId: currentRequestId() });
  } catch (e) {
    console.error('problems: could not record', e);
  }
}

/** Newest first; one business's, or everyone's. */
export async function recentProblems(db: Db, opts: { tenantId?: string | null; since?: Date; limit?: number } = {}): Promise<Problem[]> {
  const where: SQL[] = [];
  if (opts.tenantId) where.push(eq(problems.tenantId, opts.tenantId));
  if (opts.since) where.push(gt(problems.at, opts.since));
  return db
    .select()
    .from(problems)
    .where(and(...where))
    .orderBy(desc(problems.at))
    .limit(opts.limit ?? 20);
}

/** Problems per business since a time, for the health board. */
export async function problemCounts(db: Db, since: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ tenantId: problems.tenantId, n: count() })
    .from(problems)
    .where(and(gt(problems.at, since), isNotNull(problems.tenantId)))
    .groupBy(problems.tenantId);
  return new Map(rows.map((r) => [r.tenantId!, r.n]));
}

/** Cron housekeeping. */
export async function purgeOldProblems(db: Db, now = Date.now()): Promise<void> {
  await db.delete(problems).where(lt(problems.at, new Date(now - KEEP_PROBLEMS_DAYS * 24 * 60 * 60 * 1000)));
}

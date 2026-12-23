import { and, count, desc, eq, gt, inArray, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { problems, type ProblemSource } from '~/db/schema';
import type { Db } from '~/server/db';
import { currentRequestId, log } from '~/server/log';
import { errorMessage } from '~/modules/logs/rules';
import { levelFor, problemKind, type ProblemLevel } from './rules';

export type Problem = typeof problems.$inferSelect;

/** How long problems are kept (cron clears older ones). */
export const KEEP_PROBLEMS_DAYS = 30;

/** An error as one short line: its message, without the stack. */
export function errorText(err: unknown): string {
  if (err === undefined || err === null) return '';
  const text = err instanceof Error ? errorMessage(err) : typeof err === 'string' ? err : JSON.stringify(err);
  return (text ?? '').slice(0, 500);
}

/**
 * Logs a problem (an error line, #41) and keeps it for the Console's health board (issue #12). Never throws: it is
 * called from places that are already handling a failure.
 */
export async function reportProblem(
  db: Db,
  tenantId: string | null,
  source: ProblemSource,
  message: string,
  err?: unknown,
  given?: ProblemLevel,
): Promise<void> {
  const level = levelFor(err, given);
  if (level === 'fault') log.error(`${source}: ${message}`, err, { problem: source });
  else log.warn(`${source}: ${message}`, { problem: source }, err);
  try {
    await db.insert(problems).values({
      tenantId,
      source,
      message: message.slice(0, 300),
      detail: errorText(err),
      requestId: currentRequestId(),
      level,
      kind: problemKind(message),
    });
  } catch (e) {
    console.error('problems: could not record', e);
  }
}

/** `reportProblem`, at most once every ten minutes for the same thing: for what strangers can cause (D75). */
export async function reportOnce(db: Db, tenantId: string | null, source: ProblemSource, message: string, level?: ProblemLevel): Promise<void> {
  const since = new Date(Date.now() - 10 * 60_000);
  const same = and(eq(problems.source, source), eq(problems.kind, problemKind(message)), tenantId ? eq(problems.tenantId, tenantId) : isNull(problems.tenantId), gt(problems.at, since));
  const [recent] = await db.select({ id: problems.id }).from(problems).where(same).limit(1);
  if (!recent) await reportProblem(db, tenantId, source, message, undefined, level);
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

/** Faults per business since a time, not yet dealt with, for the health board. Notices don't count. */
export async function problemCounts(db: Db, since: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ tenantId: problems.tenantId, n: count() })
    .from(problems)
    .where(and(gt(problems.at, since), isNotNull(problems.tenantId), eq(problems.level, 'fault'), isNull(problems.dealtWithAt)))
    .groupBy(problems.tenantId);
  return new Map(rows.map((r) => [r.tenantId!, r.n]));
}

/** Cron housekeeping. */
export async function purgeOldProblems(db: Db, now = Date.now()): Promise<void> {
  await db.delete(problems).where(lt(problems.at, new Date(now - KEEP_PROBLEMS_DAYS * 24 * 60 * 60 * 1000)));
}

/** Repeats of one problem, listed once: how often, when first and last, and the latest one's details. */
export interface ProblemGroup {
  tenantId: string | null;
  source: ProblemSource;
  kind: string;
  level: ProblemLevel;
  count: number;
  first: Date;
  last: Problem;
}

/** Problems not yet dealt with, one row per kind, latest first; faults only unless notices are asked for. */
export async function problemGroups(db: Db, opts: { tenantId?: string; notices?: boolean; limit?: number } = {}): Promise<ProblemGroup[]> {
  const where: SQL[] = [isNull(problems.dealtWithAt)];
  if (opts.tenantId) where.push(eq(problems.tenantId, opts.tenantId));
  if (!opts.notices) where.push(eq(problems.level, 'fault'));
  const groups = await db
    .select({
      tenantId: problems.tenantId,
      source: problems.source,
      kind: problems.kind,
      level: problems.level,
      count: count(),
      first: sql<number>`min(${problems.at})`,
      lastId: sql<number>`max(${problems.id})`,
    })
    .from(problems)
    .where(and(...where))
    .groupBy(problems.tenantId, problems.source, problems.kind, problems.level)
    .orderBy(desc(sql`max(${problems.id})`))
    .limit(opts.limit ?? 30);
  if (!groups.length) return [];
  const latest = await db.select().from(problems).where(inArray(problems.id, groups.map((g) => g.lastId)));
  const byId = new Map(latest.map((p) => [p.id, p]));
  return groups.map((g) => ({ ...g, first: new Date(g.first), last: byId.get(g.lastId)! }));
}

/** Mark every current problem of one kind (for one business, or none) dealt with. Returns how many. */
export async function markDealtWith(
  db: Db,
  group: { tenantId: string | null; source: string; kind: string },
  by: string,
  now = new Date(),
): Promise<number> {
  const rows = await db
    .update(problems)
    .set({ dealtWithAt: now, dealtWithBy: by })
    .where(
      and(
        group.tenantId ? eq(problems.tenantId, group.tenantId) : isNull(problems.tenantId),
        eq(problems.source, group.source as ProblemSource),
        eq(problems.kind, group.kind),
        isNull(problems.dealtWithAt),
      ),
    )
    .returning({ id: problems.id });
  return rows.length;
}

import { and, desc, eq, gt, inArray, isNull, like, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { logs, tenants } from '~/db/schema';
import type { Db } from '~/server/db';
import { DETAILED_FOR_MINUTES, KEEP_DAYS, MAX_KEPT_LINES, type LogArea, type LogLevel, LOG_LEVELS } from './rules';

export type LogLine = typeof logs.$inferSelect;
export type NewLogLine = typeof logs.$inferInsert;

/** Keep lines from one request or job: one write, in chunks D1 accepts. Never throws (it runs as a request ends). */
export async function saveLogLines(db: Db, lines: NewLogLine[]): Promise<void> {
  try {
    for (let i = 0; i < lines.length; i += 10) await db.insert(logs).values(lines.slice(i, i + 10));
  } catch (e) {
    console.error('logs: could not keep lines', e);
  }
}

export interface LogFilter {
  /** A business's id; `null` for lines that belong to no business; undefined for all. */
  tenantId?: string | null;
  /** This level and above. */
  minLevel?: LogLevel;
  area?: LogArea;
  requestId?: string;
  /** Words in the message or source. */
  text?: string;
  /** Only lines newer than this id (the live view's polling). */
  afterId?: number;
  limit?: number;
}

/** Kept lines, newest first. */
export async function listLogs(db: Db, f: LogFilter = {}): Promise<LogLine[]> {
  const where: SQL[] = [];
  if (f.tenantId === null) where.push(isNull(logs.tenantId));
  else if (f.tenantId) where.push(eq(logs.tenantId, f.tenantId));
  if (f.minLevel && f.minLevel !== 'debug') where.push(inArray(logs.level, LOG_LEVELS.slice(LOG_LEVELS.indexOf(f.minLevel))));
  if (f.area) where.push(eq(logs.area, f.area));
  if (f.requestId) where.push(eq(logs.requestId, f.requestId));
  if (f.text) where.push(or(like(logs.message, `%${f.text}%`), like(logs.source, `%${f.text}%`))!);
  if (f.afterId) where.push(gt(logs.id, f.afterId));
  return db
    .select()
    .from(logs)
    .where(and(...where))
    .orderBy(desc(logs.id))
    .limit(Math.min(f.limit ?? 200, 500));
}

/** Switch detailed logging on for a business for an hour, or off. Returns when it ends (null when off). */
export async function setDetailedLogging(db: Db, tenantId: string, on: boolean, now = Date.now()): Promise<Date | null> {
  const until = on ? new Date(now + DETAILED_FOR_MINUTES * 60_000) : null;
  await db.update(tenants).set({ detailedLogsUntil: until }).where(eq(tenants.id, tenantId));
  return until;
}

/** Cron housekeeping: detailed lines after 3 days, the rest after 14, and never more than the cap. */
export async function purgeLogs(db: Db, now = Date.now()): Promise<void> {
  const day = 24 * 60 * 60 * 1000;
  await db.delete(logs).where(lt(logs.at, new Date(now - KEEP_DAYS.problems * day)));
  await db.delete(logs).where(and(inArray(logs.level, ['debug', 'info']), lt(logs.at, new Date(now - KEEP_DAYS.detail * day))));
  const [edge] = await db.select({ id: logs.id }).from(logs).orderBy(desc(logs.id)).limit(1).offset(MAX_KEPT_LINES);
  if (edge) await db.delete(logs).where(lte(logs.id, edge.id));
}

/** Lines per business since a time, by level, for the health board. */
export async function logCounts(db: Db, since: Date): Promise<Map<string, { warn: number; error: number }>> {
  const rows = await db
    .select({ tenantId: logs.tenantId, level: logs.level, n: sql<number>`count(*)` })
    .from(logs)
    .where(and(gt(logs.at, since), inArray(logs.level, ['warn', 'error'])))
    .groupBy(logs.tenantId, logs.level);
  const out = new Map<string, { warn: number; error: number }>();
  for (const r of rows) {
    if (!r.tenantId) continue;
    const c = out.get(r.tenantId) ?? { warn: 0, error: 0 };
    c[r.level as 'warn' | 'error'] = r.n;
    out.set(r.tenantId, c);
  }
  return out;
}

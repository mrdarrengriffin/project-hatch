import { AsyncLocalStorage } from 'node:async_hooks';
import { saveLogLines, type NewLogLine } from '~/modules/logs/service';
import { contextText, errorFields, MAX_LINES_PER_SCOPE, redact, shouldKeep, type LogArea, type LogLevel } from '~/modules/logs/rules';

/**
 * The logger (#41, D66). Call it anywhere on the server:
 *
 *   log.info('Basket priced', { itemCount: 3, totalPence: 1250 });
 *   log.error('Refund failed', err, { orderId });
 *
 * Every line goes to the Worker's log (Cloudflare's Workers Logs once deployed: searchable for 7 days) with the
 * business, area, request id and who was acting added for you, from the request or job it runs in. Warnings and
 * errors are also kept for the Console, and everything is while the business has detailed logging on. Secrets,
 * card numbers and customers' personal details are hidden before anything is written.
 */

export interface LogScope {
  requestId: string;
  tenantId: string | null;
  area: LogArea;
  /** e.g. `GET /kiosk`, or a job's name. */
  source: string;
  actor: string | null;
  /** Keep every line, not just warnings and errors (the business's detailed logging is on). */
  detailed: boolean;
}

interface Scope extends LogScope {
  lines: NewLogLine[];
  /** Set once the scope's lines are written; later lines (a page still streaming) are written one by one. */
  flushed: boolean;
}

const storage = new AsyncLocalStorage<Scope>();

/** Write kept lines. The database is loaded only here, so code that logs can be tested without Cloudflare's runtime. */
async function keep(lines: NewLogLine[]): Promise<void> {
  const { getDb } = await import('./db');
  await saveLogLines(getDb(), lines);
}

/** Run a request or job with its own log scope; its kept lines are written in one go at the end. */
export async function withLogScope<T>(scope: LogScope, fn: () => Promise<T>): Promise<T> {
  const s: Scope = { ...scope, lines: [], flushed: false };
  return storage.run(s, async () => {
    try {
      return await fn();
    } finally {
      s.flushed = true;
      if (s.lines.length) await keep(s.lines.splice(0));
    }
  });
}

/** Fill in what becomes known later in the request (the business, who is signed in, detailed logging). */
export function updateLogScope(patch: Partial<LogScope>): void {
  const s = storage.getStore();
  if (s) Object.assign(s, patch);
}

/** Whether everything is being kept right now (the business's detailed logging is on). */
export function isDetailed(): boolean {
  return storage.getStore()?.detailed ?? false;
}

/** The current request's id, to show on error pages and attach to problems. */
export function currentRequestId(): string | null {
  return storage.getStore()?.requestId ?? null;
}

const DEV = import.meta.env.DEV;
const CONSOLE: Record<LogLevel, (...a: unknown[]) => void> = { debug: console.debug, info: console.info, warn: console.warn, error: console.error };

function write(level: LogLevel, message: string, context?: Record<string, unknown>, err?: unknown): void {
  const s = storage.getStore();
  // The message too, not only the details: a card number typed into a note can end up in either (#48, B9).
  message = redact(message) as string;
  const safe = context ? (redact(context) as Record<string, unknown>) : undefined;
  const error = errorFields(err);
  // To the Worker's log: an object, whose top-level keys Workers Logs indexes for search. In development a line a
  // person can read in the terminal.
  if (DEV) {
    const where = s ? `${s.tenantId ?? '-'} ${s.source}` : '-';
    CONSOLE[level](`[${level}] ${where}: ${message}`, ...(safe ? [safe] : []), ...(err !== undefined ? [err] : []));
  } else {
    CONSOLE[level]({ message, level, tenantId: s?.tenantId ?? null, area: s?.area, requestId: s?.requestId, source: s?.source, actor: s?.actor, ...safe, ...(error ? { error } : {}) });
  }
  if (!s || !shouldKeep(level, s.detailed)) return;
  const line: NewLogLine = {
    tenantId: s.tenantId,
    level,
    area: s.area,
    message: message.slice(0, 500),
    context: contextText(context, err),
    requestId: s.requestId,
    source: s.source.slice(0, 200),
    actor: s.actor,
  };
  if (s.flushed) void keep([line]).catch(() => {});
  else if (s.lines.length < MAX_LINES_PER_SCOPE) s.lines.push(line);
}

export const log = {
  debug: (message: string, context?: Record<string, unknown>) => write('debug', message, context),
  info: (message: string, context?: Record<string, unknown>) => write('info', message, context),
  warn: (message: string, context?: Record<string, unknown>, err?: unknown) => write('warn', message, context, err),
  error: (message: string, err?: unknown, context?: Record<string, unknown>) => write('error', message, context, err),
};

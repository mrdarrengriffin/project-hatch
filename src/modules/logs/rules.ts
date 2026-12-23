/**
 * Logs (#41, D66): the rules, kept pure for tests. Every log line goes to the Worker's own log (Cloudflare's Workers
 * Logs once deployed, kept 7 days); a few are also kept in Hatch's `logs` table so the Console can show them, even in
 * local development: warnings and errors always, the rest only while a business has detailed logging on.
 */

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Where in Hatch a line came from, for filtering. */
export type LogArea = 'kiosk' | 'kds' | 'admin' | 'phone' | 'printing' | 'payments' | 'console' | 'cron' | 'live' | 'other';
export const LOG_AREAS: Record<LogArea, string> = {
  kiosk: 'Kiosk',
  kds: 'Kitchen display',
  admin: 'Admin',
  phone: 'Phone ordering',
  printing: 'Printing',
  payments: 'Payments',
  console: 'Console',
  cron: 'Scheduled jobs',
  live: 'Live updates',
  other: 'Other',
};

/** How long kept lines stay: warnings and errors two weeks, detailed lines (debug, info) three days. */
export const KEEP_DAYS = { problems: 14, detail: 3 } as const;
/** At most this many lines kept in all; the oldest go first. */
export const MAX_KEPT_LINES = 200_000;
/** At most this many lines kept from one request or job, so a loop can't fill the table. */
export const MAX_LINES_PER_SCOPE = 200;
/** How long "Detailed logging" lasts when switched on in the Console. */
export const DETAILED_FOR_MINUTES = 60;

/** The area for a request path. Actions are named by their page's area where it can be told, else `other`. */
export function areaFor(path: string): LogArea {
  if (path.startsWith('/kiosk') || path.startsWith('/api/kiosk')) return 'kiosk';
  if (path.startsWith('/kds') || path.startsWith('/api/kds') || path === '/pair') return 'kds';
  if (path.startsWith('/admin') || path.startsWith('/api/admin')) return 'admin';
  if (path.startsWith('/order')) return 'phone';
  if (path.startsWith('/api/cloudprnt') || path.startsWith('/api/print')) return 'printing';
  if (path.startsWith('/api/payments') || path.startsWith('/api/square')) return 'payments';
  if (path.startsWith('/console')) return 'console';
  if (path.startsWith('/api/menu/ws')) return 'live';
  return 'other';
}

/** A path safe to log: secrets that live in addresses (a printer's key) are hidden. */
export function safePath(path: string): string {
  return path
    .replace(/^(\/api\/printers\/[^/?#]+)\/[^/?#]+/, '$1/[key]') // /api/printers/<provider>/<key> (#48, B8)
    .replace(/^(\/api\/(?:cloudprnt|print(?!ers\/)(?:er)?))\/[^/?#]+/, '$1/[key]')
    .slice(0, 200);
}

/** Requests too routine for a line of their own even with detailed logging: built files, photos, icons. */
export function isRoutineFile(path: string): boolean {
  return /^\/(_astro|media|fonts|favicon|@|node_modules)\b|\.(js|css|map|png|jpe?g|webp|svg|ico|woff2?)$/.test(path);
}

/** Whether a line is kept in Hatch's table (it always goes to the Worker's log). */
export function shouldKeep(level: LogLevel, detailed: boolean): boolean {
  return detailed || level === 'warn' || level === 'error';
}

export const atLeast = (level: LogLevel, min: LogLevel) => LOG_LEVELS.indexOf(level) >= LOG_LEVELS.indexOf(min);

/** Keys never written to a log, at any depth: secrets, card details and customers' personal details. */
const SECRET_KEY = /pass(word)?|secret|token|authori[sz]ation|cookie|api_?key|card_?(number|no)|\bpan\b|cvv|cvc|email|phone|customer_?name|^name_?on_?card$/i;
/** A card number written out anywhere in a value (13 to 19 digits, maybe spaced). */
/**
 * Field names, case kept, for keys, PINs, codes and names: `key`, `printerKey`, `pin_hash`, `pairingCode`, `name`
 * (#48, B9). Not `errorCode` or `statusCode`, which help with problems and reveal nothing.
 */
const PRIVATE_FIELD = /^(key|pin|code|name)$|_(key|pin|code)$|^pin|(?<!error|status)(Key|Pin|Code)$/;
const CARD_NUMBER = /\b(?:\d[ -]?){12,18}\d\b/g;
const MAX_CONTEXT_CHARS = 4000;

/** A copy of the context with secrets and personal details hidden, safe to log. */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.replace(CARD_NUMBER, '[card number]').slice(0, 1000);
  if (value === null || typeof value !== 'object') return value;
  if (depth > 4) return '[…]';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = SECRET_KEY.test(k) || PRIVATE_FIELD.test(k) ? '[hidden]' : redact(v, depth + 1);
  return out;
}

/**
 * What an error says, safe to keep. A failed query's message is its SQL followed by every value sent with it (names,
 * receipts): only the SQL and the database's own reason stay (D75).
 */
export function errorMessage(err: Error): string {
  if (!err.message.startsWith('Failed query:')) return err.message || err.name;
  const cause = err.cause instanceof Error ? err.cause.message : '';
  return `${cause ? `${cause} · ` : ''}${err.message.split(/\nparams:/)[0]}`;
}

/** An error as plain fields: its name, message and the top of its stack. */
export function errorFields(err: unknown): { name: string; message: string; stack?: string } | undefined {
  if (err === undefined || err === null) return undefined;
  if (err instanceof Error) {
    return { name: err.name, message: redact(errorMessage(err)) as string, stack: stackLines(err) };
  }
  return { name: 'Error', message: redact(typeof err === 'string' ? err : JSON.stringify(err)) as string };
}

/** Where it happened: the stack repeats the message first, so only its own lines are kept. */
function stackLines(err: Error): string | undefined {
  return err.stack?.split('\n').filter((l) => /^\s*at /.test(l)).slice(0, 8).join('\n') || undefined;
}

/** Context as stored: redacted JSON, cut to a sensible size; null when there is none. */
export function contextText(context: Record<string, unknown> | undefined, err?: unknown): string | null {
  const error = errorFields(err);
  if (!context && !error) return null;
  const json = JSON.stringify({ ...(redact(context ?? {}) as object), ...(error ? { error } : {}) });
  return json.length > MAX_CONTEXT_CHARS ? `${json.slice(0, MAX_CONTEXT_CHARS)}…` : json;
}

/** A short id for a request: Cloudflare's ray id when there is one, so the two can be matched. */
export function requestIdFrom(headers: Headers, random = () => crypto.randomUUID()): string {
  return headers.get('cf-ray')?.split('-')[0] || random().replace(/-/g, '').slice(0, 16);
}

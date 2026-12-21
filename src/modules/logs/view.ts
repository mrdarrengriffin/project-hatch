import { LOG_AREAS, LOG_LEVELS, type LogArea, type LogLevel } from './rules';
import type { LogFilter, LogLine } from './service';

/**
 * The Console's Logs page (#41): reading its filters from the address, and each line as the page and its live view
 * show it. Pure, for tests and for the page and its JSON to agree.
 */

export interface LogQuery {
  business: string;
  level: LogLevel;
  area: LogArea | '';
  request: string;
  q: string;
}

const isLevel = (v: string): v is LogLevel => (LOG_LEVELS as readonly string[]).includes(v);
const isArea = (v: string): v is LogArea => v in LOG_AREAS;

export function readLogQuery(params: URLSearchParams): LogQuery {
  const level = params.get('level') ?? '';
  const area = params.get('area') ?? '';
  return {
    business: (params.get('business') ?? '').slice(0, 64),
    level: isLevel(level) ? level : 'debug',
    area: isArea(area) ? area : '',
    request: (params.get('request') ?? '').trim().slice(0, 64),
    q: (params.get('q') ?? '').trim().slice(0, 100),
  };
}

/** `business` is a business's id, `none` for lines with no business, or blank for every business. */
export function logFilter(q: LogQuery, afterId?: number): LogFilter {
  return {
    tenantId: q.business === 'none' ? null : q.business || undefined,
    minLevel: q.level,
    area: q.area || undefined,
    requestId: q.request || undefined,
    text: q.q || undefined,
    afterId,
  };
}

export interface LogRow {
  id: number;
  at: string;
  level: LogLevel;
  business: string;
  area: string;
  source: string;
  message: string;
  actor: string;
  requestId: string;
  /** Pretty-printed context, or blank. */
  context: string;
}

const time = (d: Date) =>
  d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/London' });

export function logRow(l: LogLine, names: Map<string, string>): LogRow {
  let context = '';
  if (l.context) {
    try {
      context = JSON.stringify(JSON.parse(l.context), null, 2);
    } catch {
      context = l.context;
    }
  }
  return {
    id: l.id,
    at: time(l.at),
    level: l.level,
    business: l.tenantId ? names.get(l.tenantId) ?? l.tenantId : '',
    area: LOG_AREAS[l.area] ?? l.area,
    source: l.source,
    message: l.message,
    actor: l.actor ?? '',
    requestId: l.requestId ?? '',
    context,
  };
}

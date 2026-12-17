import { worst, type DeviceState, type Level } from '~/modules/devices/health';
import type { BusinessStatus } from '~/db/schema';

/** How the Console's health board judges each part of a business (issue #12). Same levels as devices (D41). */
export type Check = DeviceState;

/** The scheduled job runs every 5 minutes; this long without a run is a problem. */
export const CRON_LATE_MINUTES = 15;

export function cronCheck(lastRun: Date | null, now = Date.now()): Check {
  if (!lastRun) return { level: 'warn', text: 'Hasn’t run yet' };
  const minutes = Math.floor((now - lastRun.getTime()) / 60_000);
  const ago = minutes < 1 ? 'just now' : `${minutes} min ago`;
  return minutes >= CRON_LATE_MINUTES ? { level: 'bad', text: `Last ran ${ago}` } : { level: 'ok', text: `Ran ${ago}` };
}

export interface ConnectionLike {
  status: 'connected' | 'revoked' | 'error';
  environment: 'sandbox' | 'production';
}

/**
 * The business's Square connection. Not connected is only a problem once the business is active; test mode while
 * active means no real takings.
 */
export function squareCheck(payments: 'simulated' | 'square', conn: ConnectionLike | null, status: BusinessStatus): Check {
  if (payments === 'simulated') return { level: 'off', text: 'Simulated payments' };
  if (!conn) return { level: status === 'active' ? 'warn' : 'off', text: 'Not connected' };
  if (conn.status === 'revoked') return { level: 'bad', text: 'Access removed in Square' };
  if (conn.status === 'error') return { level: 'bad', text: 'Connection failing' };
  if (conn.environment === 'sandbox') return { level: status === 'active' ? 'warn' : 'ok', text: 'Test mode' };
  return { level: 'ok', text: 'Connected' };
}

export function problemsCheck(count: number): Check {
  if (!count) return { level: 'ok', text: 'None' };
  return { level: 'warn', text: `${count} in 24 hours` };
}

const RANK: Record<Level, number> = { bad: 0, warn: 1, ok: 2, off: 3 };

/** Worst first, then by name. */
export function byWorst<T extends { level: Level; name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => RANK[a.level] - RANK[b.level] || a.name.localeCompare(b.name));
}

/** A business's overall level: the worst of its checks. */
export function overallLevel(levels: Level[]): Level {
  return worst(levels.map((level) => ({ level, text: '' })));
}

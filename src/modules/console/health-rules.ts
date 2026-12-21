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

/** The card provider in use, as the health board needs it (D49). */
export interface ProviderLike {
  name: string;
  /** False for a provider with no account to connect (a standalone card machine). */
  needsAccount: boolean;
}

/**
 * The business's card payments: the provider in use and its connection. Nothing set up is only a problem once the
 * business is active; test mode while active means no real takings. A provider with no account is always fine.
 */
export function paymentsCheck(payments: 'simulated' | 'live', provider: ProviderLike | null, conn: ConnectionLike | null, status: BusinessStatus): Check {
  if (payments === 'simulated') return { level: 'off', text: 'Simulated payments' };
  if (provider && !provider.needsAccount) return { level: 'ok', text: provider.name };
  if (!provider || !conn) return { level: status === 'active' ? 'warn' : 'off', text: 'Not connected' };
  if (conn.status === 'revoked') return { level: 'bad', text: `Access removed in ${provider.name}` };
  if (conn.status === 'error') return { level: 'bad', text: `${provider.name}: connection failing` };
  if (conn.environment === 'sandbox') return { level: status === 'active' ? 'warn' : 'ok', text: `${provider.name}: test mode` };
  return { level: 'ok', text: `${provider.name}: connected` };
}

export function problemsCheck(count: number): Check {
  if (!count) return { level: 'ok', text: 'None' };
  return { level: 'warn', text: `${count} ${count === 1 ? 'fault' : 'faults'} in 24 hours` };
}

/** When something last happened, short: minutes, then hours up to two days, then the date. */
export function agoText(d: Date, now = Date.now()): string {
  const m = Math.floor((now - d.getTime()) / 60_000);
  if (m < 60) return `${Math.max(m, 0)} min ago`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h ago`;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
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

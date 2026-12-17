import { env } from 'cloudflare:workers';

/** When the scheduled job last started, for the Console's health board (issue #12). Kept in KV: one key, no history. */
const KEY = 'cron:last-run';

export async function markCronRun(now = Date.now()): Promise<void> {
  await env.SESSION.put(KEY, String(now));
}

export async function lastCronRun(): Promise<Date | null> {
  const v = await env.SESSION.get(KEY);
  return v ? new Date(Number(v)) : null;
}

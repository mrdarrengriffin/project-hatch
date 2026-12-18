/**
 * Scheduled jobs (issue #12): what one run of a job leaves behind for the Console. Pure, so it can be tested without
 * the Worker.
 */

export interface JobRun {
  /** When it started, UTC milliseconds. */
  at: number;
  /** How long it took. */
  ms: number;
  ok: boolean;
  /** What it did ("3 unpaid orders expired"), or why it failed. */
  text: string;
  /** Started with Run now in the Console rather than by the schedule. */
  manual: boolean;
}

/** A finished run: the job's count turned into words, or the error's message. */
export function jobRun(at: number, ms: number, manual: boolean, outcome: { count: number | void; summary: (n: number) => string } | { error: unknown }): JobRun {
  if ('error' in outcome) return { at, ms, ok: false, text: errorMessage(outcome.error), manual };
  const text = typeof outcome.count === 'number' ? (outcome.count ? outcome.summary(outcome.count) : 'Nothing to do') : 'Done';
  return { at, ms, ok: true, text, manual };
}

function errorMessage(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return (text || 'Failed').slice(0, 200);
}

/** Saved runs with newer ones laid over them; a run saved earlier never replaces a later one. */
export function mergeRuns(saved: Record<string, JobRun>, fresh: Record<string, JobRun>): Record<string, JobRun> {
  const out = { ...saved };
  for (const [id, run] of Object.entries(fresh)) if (!out[id] || out[id].at <= run.at) out[id] = run;
  return out;
}

/** "1 unpaid order expired" / "3 unpaid orders expired". */
export const counted = (one: string, many: string, rest: string) => (n: number) => `${n} ${n === 1 ? one : many} ${rest}`;

/** The schedule in `cloudflare.config.ts` (`*\/5 * * * *`): every job, every 5 minutes on the clock. */
export const EVERY_MINUTES = 5;

/** When the schedule next fires after a moment: the next whole 5 minutes (cron runs on UTC minutes). */
export function nextScheduledRun(now: number, everyMinutes = EVERY_MINUTES): Date {
  const step = everyMinutes * 60_000;
  return new Date(Math.floor(now / step) * step + step);
}

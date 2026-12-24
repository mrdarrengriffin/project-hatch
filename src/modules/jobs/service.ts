import { env } from 'cloudflare:workers';
import { remindAndForget } from '~/modules/alerts/service';
import { learnWaitTimes } from '~/modules/orders/waiting';
import { issueInvoices } from '~/modules/billing/service';
import type { Db } from '~/server/db';
import { purgeOldLoginFailures } from '~/server/auth/auth';
import { discardStaleResults, fillAiCosts } from '~/modules/ai/photos/service';
import { expirePendingDevices } from '~/modules/devices/service';
import { removeOldNames } from '~/modules/orders/names';
import { expireStaleOpenOrders } from '~/modules/orders/service';
import { refreshDueConnections } from '~/modules/payments/connections';
import { syncAllPendingRefunds } from '~/modules/payments/service';
import { syncAllTerminalHealth } from '~/modules/payments/terminals';
import { markCronRun } from '~/modules/problems/heartbeat';
import { purgeOldProblems, reportProblem } from '~/modules/problems/service';
import { closeStaleSessions } from '~/modules/sessions/service';
import { purgeOldPrintJobs } from '~/modules/printing/service';
import { counted, jobRun, mergeRuns, type JobRun } from './rules';
import { purgeLogs } from '~/modules/logs/service';
import { purgeOldNotifications, watchTradingTrucks } from '~/modules/notifications/service';
import { currentRequestId, log, withLogScope } from '~/server/log';

/**
 * The scheduled jobs (issue #12): the Worker's cron runs them all every 5 minutes (`cloudflare.config.ts`), and the
 * Console lists them with when each last ran and can run one now. The dev server has no schedule, so there Run now
 * is the only way they run.
 */

export interface Job {
  id: string;
  name: string;
  description: string;
  run: (db: Db, manual: boolean) => Promise<number | void>;
  /** Words for what a run did, given how many things it handled. */
  summary: (n: number) => string;
}

export const JOBS: readonly Job[] = [
  {
    id: 'collection-reminders',
    name: 'Send collection reminders',
    description: 'Customers who asked for a notification are told it’s time to collect (#59). While a business trades it’s checked every 30 seconds; this covers the rest, and forgets phones a day after their order.',
    run: (db) => remindAndForget(db),
    summary: counted('reminder', 'reminders', 'sent'),
  },
  {
    id: 'expire-orders',
    name: 'Expire unpaid orders',
    description: 'Orders left unpaid at the kiosk are cancelled.',
    run: (db) => expireStaleOpenOrders(db),
    summary: counted('unpaid order', 'unpaid orders', 'expired'),
  },
  {
    id: 'close-sessions',
    name: 'Close sessions',
    description: 'Trading sessions left open from an earlier day are closed.',
    run: (db) => closeStaleSessions(db),
    summary: counted('session', 'sessions', 'closed'),
  },
  {
    id: 'expire-devices',
    name: 'Expire pairing codes',
    description: 'Pairing codes nobody used are forgotten.',
    run: (db) => expirePendingDevices(db),
    summary: counted('pairing code', 'pairing codes', 'expired'),
  },
  {
    // The id is from when Square was the only card provider; kept so the last run still shows.
    id: 'refresh-square',
    name: 'Refresh card providers',
    description: 'Card provider access expires (Square’s after 30 days), so connections are refreshed weekly and never lapse (D34).',
    run: (db) => refreshDueConnections(db),
    summary: counted('connection', 'connections', 'refreshed'),
  },
  {
    id: 'settle-refunds',
    name: 'Settle refunds',
    description: 'Card refunds the provider’s webhook didn’t settle are checked with the provider (D38).',
    run: (db) => syncAllPendingRefunds(db),
    summary: counted('refund', 'refunds', 'settled'),
  },
  {
    id: 'card-machine-health',
    name: 'Card machine health',
    description: 'Each card machine’s state is fetched for the health board.',
    run: (db) => syncAllTerminalHealth(db),
    summary: counted('card machine', 'card machines', 'checked'),
  },
  {
    id: 'watch-devices',
    name: 'Watch devices',
    description: 'Trading businesses’ devices are checked every 30 seconds; this restarts the check if it ever stopped.',
    run: (db) => watchTradingTrucks(db),
    summary: counted('business', 'businesses', 'watched'),
  },
  {
    id: 'clear-notifications',
    name: 'Clear old notifications',
    description: 'Device notifications are deleted after 30 days.',
    run: (db) => purgeOldNotifications(db),
    summary: counted('notification', 'notifications', 'deleted'),
  },
  {
    id: 'clear-sign-in-failures',
    name: 'Clear old sign-in failures',
    description: 'Failed sign-ins older than a day are forgotten, so lock-outs end.',
    run: (db) => purgeOldLoginFailures(db),
    summary: () => 'Done',
  },
  {
    id: 'clear-problems',
    name: 'Clear old problems',
    description: 'Problems older than 30 days are removed from the log.',
    run: (db) => purgeOldProblems(db),
    summary: () => 'Done',
  },
  {
    id: 'clear-logs',
    name: 'Clear old log lines',
    description: 'Kept log lines are removed after 14 days (detailed ones after 3), and never more than 200,000 are kept.',
    run: (db) => purgeLogs(db),
    summary: () => 'Done',
  },
  {
    id: 'clear-print-jobs',
    name: 'Clear old print jobs',
    description: 'Print jobs are deleted after a week: they keep customer names and logos (#51).',
    run: (db) => purgeOldPrintJobs(db),
    summary: counted('print job', 'print jobs', 'deleted'),
  },
  {
    id: 'remove-names',
    name: 'Remove customers’ names',
    description: 'Names come off orders after 30 days, nightly at 3am; the orders stay for reports (D76).',
    run: (db, manual) => removeOldNames(db, manual),
    summary: counted('name', 'names', 'removed'),
  },
  {
    id: 'ai-costs',
    name: 'AI costs',
    description: 'What each AI run cost is read from the AI Gateway’s logs, for AI usage and costs.',
    run: (db) => fillAiCosts(db),
    summary: counted('AI run', 'AI runs', 'priced'),
  },
  {
    id: 'learn-wait-times',
    name: 'Learn waiting times',
    description: 'Each brand’s waiting time is learned from its last four weeks of orders, nightly at 3am (#16).',
    run: (db, manual) => learnWaitTimes(db, manual),
    summary: counted('brand', 'brands', 'updated'),
  },
  {
    id: 'issue-invoices',
    name: 'Issue invoices',
    description: 'Last month’s invoice for every business with billing on, once each, two hours after its business day turns on the 1st (#26, B6).',
    run: (db) => issueInvoices(db),
    summary: counted('invoice', 'invoices', 'issued'),
  },
  {
    id: 'discard-ai-photos',
    name: 'Remove leftover AI photos',
    description: 'AI photos made from a photo that’s since been replaced or removed.',
    run: (db) => discardStaleResults(db),
    summary: counted('AI photo', 'AI photos', 'discarded'),
  },
];

/** One job, in its own log scope (#41): its lines are listed under the job's name. */
function runOne(db: Db, job: Job, manual: boolean): Promise<JobRun> {
  // A job run from the Console shares the Console request's id, so the two can be read together.
  const requestId = (manual && currentRequestId()) || crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return withLogScope({ requestId, tenantId: null, area: 'cron', source: job.name, actor: manual ? 'console' : 'cron', detailed: false }, () => runJob(db, job, manual));
}

async function runJob(db: Db, job: Job, manual: boolean): Promise<JobRun> {
  const at = Date.now();
  try {
    const count = await job.run(db, manual);
    const run = jobRun(at, Date.now() - at, manual, { count, summary: job.summary });
    if (run.text !== 'Nothing to do' && run.text !== 'Done') log.info(`${job.name}: ${run.text}`);
    return run;
  } catch (error) {
    // Kept for the health board; one job failing never stops the rest.
    await reportProblem(db, null, 'cron', `Scheduled job "${job.name}" failed`, error);
    return jobRun(at, Date.now() - at, manual, { error });
  }
}

/** The cron's run: every job at once, then one save of how each went. */
export async function runScheduledJobs(db: Db): Promise<void> {
  await markCronRun();
  const runs = await Promise.all(JOBS.map(async (job) => [job.id, await runOne(db, job, false)] as const));
  await saveRuns(Object.fromEntries(runs));
}

/** Run now, from the Console. */
export async function runJobNow(db: Db, id: string): Promise<JobRun | null> {
  const job = JOBS.find((j) => j.id === id);
  if (!job) return null;
  const run = await runOne(db, job, true);
  await saveRuns({ [id]: run });
  return run;
}

// Every job's last run in one KV key: one write per cron run, no history.
const RUNS_KEY = 'cron:jobs';

export async function lastJobRuns(): Promise<Record<string, JobRun>> {
  return ((await env.SESSION.get(RUNS_KEY, 'json')) as Record<string, JobRun> | null) ?? {};
}

async function saveRuns(fresh: Record<string, JobRun>): Promise<void> {
  await env.SESSION.put(RUNS_KEY, JSON.stringify(mergeRuns(await lastJobRuns(), fresh)));
}

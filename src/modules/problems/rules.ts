import { AppError } from '~/server/errors';

/**
 * Problems (#41): the rules, pure for tests. A **fault** is Hatch failing (a page, job or payment step); a **notice**
 * is something expected that Hatch handled and, where a person was involved, already told them about (a webhook with
 * a bad signature, a connect link that expired). Only faults count against a business on the health board.
 */
export type ProblemLevel = 'fault' | 'notice';

/** The level when the caller doesn't say: an AppError is a message a person was shown, so a notice. */
export function levelFor(err: unknown, given?: ProblemLevel): ProblemLevel {
  return given ?? (err instanceof AppError ? 'notice' : 'fault');
}

/**
 * What groups repeats: the message with the parts that change each time taken out (ids, order numbers, times), so
 * "Queuing order 1234 to print failed" and "…order 1240…" are one kind.
 */
export function problemKind(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '…')
    .replace(/\b[0-9a-f]{12,}\b/gi, '…')
    .replace(/\d+/g, '#')
    .slice(0, 300);
}

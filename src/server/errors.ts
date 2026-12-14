/**
 * The one error type services throw for things the user can fix or should be told about: a broken rule, something
 * missing or not theirs, a clash, a forbidden step. Anything else is a bug and stays a 500.
 */
export type AppErrorCode = 'invalid' | 'not_found' | 'conflict' | 'forbidden';

export class AppError extends Error {
  constructor(
    message: string,
    readonly code: AppErrorCode = 'invalid',
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new AppError(`${what} not found.`, 'not_found');

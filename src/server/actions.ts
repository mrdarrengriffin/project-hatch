import { ActionError, type ActionAPIContext } from 'astro:actions';
import type { Role } from '~/db/schema';
import { ctxFrom, type Ctx } from './context';
import { AppError } from './errors';

export const STAFF_ROLES: readonly Role[] = ['owner', 'staff', 'platform'];
export const OWNER_ROLES: readonly Role[] = ['owner', 'platform'];

/** Second line of defence behind the middleware's path guard. */
export function requireRole(user: App.Locals['user'], roles: readonly Role[]) {
  if (!user) throw new ActionError({ code: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (!roles.includes(user.role)) throw new ActionError({ code: 'FORBIDDEN', message: 'Not allowed.' });
}

const ACTION_CODES = {
  invalid: 'BAD_REQUEST',
  not_found: 'NOT_FOUND',
  conflict: 'CONFLICT',
  forbidden: 'FORBIDDEN',
} as const;

/** Turn `AppError`s into action errors the page can show; anything else stays a 500. */
export async function asAction<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) throw new ActionError({ code: ACTION_CODES[e.code], message: e.message });
    throw e;
  }
}

/**
 * The shape of every action handler: check the role (or `'public'` for the kiosk), build the `Ctx`, run the
 * service call, map its errors. Handlers hold no queries of their own.
 */
export function guarded<I, O>(roles: readonly Role[] | 'public', fn: (input: I, ctx: Ctx) => Promise<O>) {
  return async (input: I, { locals }: ActionAPIContext): Promise<O> => {
    if (roles !== 'public') requireRole(locals.user, roles);
    return asAction(() => fn(input, ctxFrom(locals)));
  };
}

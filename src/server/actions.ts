import { ActionError, type ActionAPIContext } from 'astro:actions';
import { allows, type Need } from '~/modules/staff/permissions';
import { ctxFrom, type Ctx } from './context';
import { AppError } from './errors';

/** Who may call an action: a signed-in person with this need, and/or the paired KDS (D43). */
export interface Access {
  need: Need;
  kds?: boolean;
}

/** People in the admin who meet `need`. */
export const can = (need: Need): Access => ({ need });
/** The paired KDS, or people in the admin who meet `need` (devices, stock, orders). */
export const kitchen = (need: Need): Access => ({ need, kds: true });

/** Second line of defence behind the middleware's path guard. */
export function requireAccess(locals: App.Locals, access: Access) {
  if (access.kds && locals.device?.kind === 'kds' && locals.device.status === 'active') return;
  const { user } = locals;
  if (!user) throw new ActionError({ code: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (!allows(user, access.need)) throw new ActionError({ code: 'FORBIDDEN', message: 'You don’t have access to do that.' });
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
export function guarded<I, O>(access: Access | 'public', fn: (input: I, ctx: Ctx) => Promise<O>) {
  return async (input: I, { locals }: ActionAPIContext): Promise<O> => {
    if (access !== 'public') requireAccess(locals, access);
    return asAction(() => fn(input, ctxFrom(locals)));
  };
}

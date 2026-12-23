import { ActionError, type ActionAPIContext } from 'astro:actions';
import { allows, type Need } from '~/modules/staff/permissions';
import { ctxFrom, type Ctx } from './context';
import { getDb } from './db';
import { AppError } from './errors';
import { reportProblem } from '~/modules/problems/service';
import { ProviderError } from '~/providers/payments/types';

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

/**
 * Turn `AppError`s into action errors the page can show. Anything else is recorded as a problem and answered with a
 * plain sentence: an error's own words can hold SQL or a customer's name (D75). Staff still see what their card
 * provider said.
 */
export async function asAction<T>(fn: () => Promise<T>, locals: App.Locals): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) throw new ActionError({ code: ACTION_CODES[e.code], message: e.message });
    if (e instanceof ActionError) throw e;
    await reportProblem(getDb(), locals.tenant?.id ?? null, 'error', 'Something staff or a customer tapped failed', e);
    if (e instanceof ProviderError && (locals.user || locals.device)) throw new ActionError({ code: 'BAD_GATEWAY', message: e.message });
    throw new ActionError({ code: 'INTERNAL_SERVER_ERROR', message: 'Something went wrong. Please try again.' });
  }
}

/**
 * The shape of every action handler: check the role (or `'public'` for the kiosk), build the `Ctx`, run the
 * service call, map its errors. Handlers hold no queries of their own.
 */
export function guarded<I, O>(access: Access | 'public', fn: (input: I, ctx: Ctx) => Promise<O>) {
  return async (input: I, { locals }: ActionAPIContext): Promise<O> => {
    if (access !== 'public') requireAccess(locals, access);
    return asAction(() => fn(input, ctxFrom(locals)), locals);
  };
}

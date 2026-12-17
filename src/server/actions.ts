import { ActionError, type ActionAPIContext } from 'astro:actions';
import type { Role } from '~/db/schema';
import { ctxFrom, type Ctx } from './context';
import { AppError } from './errors';

import { MANAGER_ROLES } from './auth/guard';
export { MANAGER_ROLES, OWNER_ROLES, STAFF_ROLES } from './auth/guard';

/** Who may call an action: these roles, or also a paired KDS screen (D43). */
export type Access = readonly Role[] | { roles: readonly Role[]; kds: true };

/** Kitchen actions: the paired KDS, and managers working from the admin (devices, stock). */
export const KITCHEN: Access = { roles: MANAGER_ROLES, kds: true };

/** Second line of defence behind the middleware's path guard. */
export function requireAccess(locals: App.Locals, access: Access) {
  const roles = 'kds' in access ? access.roles : access;
  if ('kds' in access && locals.device?.kind === 'kds' && locals.device.status === 'active') return;
  const { user } = locals;
  if (!user) throw new ActionError({ code: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (!roles.includes(user.role)) throw new ActionError({ code: 'FORBIDDEN', message: 'Not allowed.' });
}

export function requireRole(user: App.Locals['user'], roles: readonly Role[]) {
  requireAccess({ user, device: null } as App.Locals, roles);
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

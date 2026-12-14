import { ActionError } from 'astro:actions';
import type { Role } from '../db/schema';
import { ImageError } from '../server/media/images';
import { MenuError } from '../server/menu/admin';

export const STAFF_ROLES: readonly Role[] = ['owner', 'staff', 'platform'];
export const OWNER_ROLES: readonly Role[] = ['owner', 'platform'];

/** Second line of defence behind the middleware's path guard. */
export function requireRole(user: App.Locals['user'], roles: readonly Role[]) {
  if (!user) throw new ActionError({ code: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (!roles.includes(user.role)) throw new ActionError({ code: 'FORBIDDEN', message: 'Not allowed.' });
}

/** Turn domain errors into action errors the page can show; anything else stays a 500. */
export async function asAction<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof MenuError) {
      const code = e.code === 'not_found' ? 'NOT_FOUND' : e.code === 'conflict' ? 'CONFLICT' : 'BAD_REQUEST';
      throw new ActionError({ code, message: e.message });
    }
    if (e instanceof ImageError) throw new ActionError({ code: 'BAD_REQUEST', message: e.message });
    throw e;
  }
}

import type { Db } from './db';
import { getDb } from './db';
import type { SessionUser } from './auth/auth';
import type { Tenant } from '~/modules/tenancy/service';

/**
 * Who is asking, for which tenant. Every service function takes one, so tenancy is applied in one place:
 * services filter by `ctx.tenantId`, which comes from the subdomain or the signed-in user, never from input.
 */
export interface Ctx {
  db: Db;
  tenantId: string;
  tenant: Tenant;
  user: SessionUser | null;
}

export function ctxFrom(locals: App.Locals): Ctx {
  return { db: getDb(), tenantId: locals.tenant.id, tenant: locals.tenant, user: locals.user };
}

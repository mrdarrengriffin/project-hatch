import type { Db } from './db';
import { getDb } from './db';
import type { SessionUser } from './auth/auth';
import type { Tenant } from '~/modules/tenancy/service';
import type { Device } from '~/modules/devices/service';

/**
 * Who is asking, for which tenant. Every service function takes one, so tenancy is applied in one place:
 * services filter by `ctx.tenantId`, which comes from the subdomain or the signed-in user, never from input.
 */
/** A context for platform routes (webhooks) that find their business themselves. */
export function ctxForTenant(db: Db, tenant: Tenant): Ctx {
  return { db, tenantId: tenant.id, tenant, user: null, device: null };
}

export interface Ctx {
  db: Db;
  tenantId: string;
  tenant: Tenant;
  user: SessionUser | null;
  /** The paired KDS screen acting, when it's the KDS rather than a signed-in person (D43). */
  device: Device | null;
}

export function ctxFrom(locals: App.Locals): Ctx {
  return { db: getDb(), tenantId: locals.tenant.id, tenant: locals.tenant, user: locals.user, device: locals.device ?? null };
}

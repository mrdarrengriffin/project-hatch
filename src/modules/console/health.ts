import { asc, max } from 'drizzle-orm';
import { orders, tenants } from '~/db/schema';
import { ctxForTenant } from '~/server/context';
import { paymentsMode } from '~/server/config';
import type { Db } from '~/server/db';
import { devicesAtAGlance, type DeviceGlance } from '~/modules/devices/glance';
import type { Level } from '~/modules/devices/health';
import { brandProvider, getConnection } from '~/modules/payments/connections';
import { problemCounts } from '~/modules/problems/service';
import { orderingState } from '~/modules/sessions/service';
import { currentBrand, type Tenant } from '~/modules/tenancy/service';
import { byWorst, overallLevel, paymentsCheck, problemsCheck, type Check } from './health-rules';

/** One business on the Console's health board (issue #12): what the owner's Today page would say, and more. */
export interface BusinessHealth {
  tenant: Tenant;
  name: string;
  level: Level;
  trading: 'open' | 'paused' | 'closed' | null;
  devices: DeviceGlance | null;
  payments: Check;
  problems: Check;
  lastOrderAt: Date | null;
  /** Set when the business couldn't be checked at all. */
  failed?: string;
}

export async function healthBoard(db: Db, now = Date.now()): Promise<BusinessHealth[]> {
  const [all, counts, lastOrders] = await Promise.all([
    db.select().from(tenants).orderBy(asc(tenants.name)),
    problemCounts(db, new Date(now - 24 * 60 * 60 * 1000)),
    db.select({ tenantId: orders.tenantId, at: max(orders.createdAt) }).from(orders).groupBy(orders.tenantId),
  ]);
  const lastOrder = new Map(lastOrders.map((r) => [r.tenantId, r.at]));
  const rows = await Promise.all(all.map((t) => checkBusiness(db, t, counts.get(t.id) ?? 0, lastOrder.get(t.id) ?? null)));
  return byWorst(rows);
}

async function checkBusiness(db: Db, tenant: Tenant, problemCount: number, lastOrderAt: Date | null): Promise<BusinessHealth> {
  const problems = problemsCheck(problemCount);
  const base = { tenant, name: tenant.name, problems, lastOrderAt };
  try {
    const ctx = ctxForTenant(db, tenant);
    const brand = await currentBrand(ctx);
    const [ordering, connection, provider] = await Promise.all([orderingState(ctx, brand.id), getConnection(ctx, brand.id), brandProvider(ctx, brand.id)]);
    const devices = await devicesAtAGlance(ctx, brand.id, ordering.state !== 'closed');
    const inUse = provider && { name: provider.name, needsAccount: provider.capabilities.connect !== 'none' };
    const payments = paymentsCheck(paymentsMode(), inUse, connection, tenant.status);
    const deviceLevel: Level = devices.needing ? (devices.overall === 'bad' ? 'bad' : 'warn') : devices.overall;
    return { ...base, trading: ordering.state, devices, payments, level: overallLevel([deviceLevel, payments.level, problems.level]) };
  } catch (err) {
    // One broken business mustn't hide the rest.
    const failed = err instanceof Error ? err.message : String(err);
    return { ...base, trading: null, devices: null, payments: { level: 'bad', text: 'Couldn’t check' }, level: 'bad', failed };
  }
}

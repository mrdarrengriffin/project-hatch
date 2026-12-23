import { and, eq, inArray } from 'drizzle-orm';
import { settings, type SettingsScope } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError } from '~/server/errors';
import { cleanOverrides, resolveSettings, SCOPES, type SettingsGroup, type SettingsOf } from './resolve';
import { businessSettings } from './groups';
import { businessDate } from '~/server/time';

/** Where a reading applies: the brand, location and device it is for (each optional). */
export interface ScopeChain {
  brandId?: string | null;
  locationId?: string | null;
  deviceId?: string | null;
}

function chainIds(ctx: Ctx, chain: ScopeChain): Record<SettingsScope, string | null | undefined> {
  return { account: ctx.tenantId, brand: chain.brandId, location: chain.locationId, device: chain.deviceId };
}

/** The effective settings for a group: defaults, then account, brand, location and device overrides. */
export async function getSettings<G extends SettingsGroup>(ctx: Ctx, group: G, chain: ScopeChain = {}): Promise<SettingsOf<G>> {
  const ids = chainIds(ctx, chain);
  const wanted = SCOPES.filter((s) => group.scopes.includes(s) && ids[s]);
  const rows = await ctx.db
    .select()
    .from(settings)
    .where(
      and(
        eq(settings.tenantId, ctx.tenantId),
        eq(settings.group, group.id),
        inArray(settings.scopeId, wanted.map((s) => ids[s]!)),
      ),
    );
  const layers = wanted.map((s) => rows.find((r) => r.scope === s && r.scopeId === ids[s])?.values);
  return resolveSettings(group, layers);
}

/** What one scope overrides (for the admin form, which shows inherited values for the rest). */
export async function getOverrides(ctx: Ctx, group: SettingsGroup, scope: SettingsScope, scopeId: string) {
  const [row] = await ctx.db
    .select({ values: settings.values })
    .from(settings)
    .where(
      and(
        eq(settings.tenantId, ctx.tenantId),
        eq(settings.scope, scope),
        eq(settings.scopeId, scopeId),
        eq(settings.group, group.id),
      ),
    );
  // A field or choice Hatch has since renamed or removed is dropped, so saving the rest still works.
  const shape = group.schema.shape;
  return Object.fromEntries(Object.entries(row?.values ?? {}).filter(([key, value]) => shape[key]?.safeParse(value).success));
}

/**
 * Replace one scope's overrides for a group. Fields left out inherit again; an empty set removes the row.
 * The caller checks that `scopeId` (brand, location, device) belongs to the tenant.
 */
export async function saveOverrides(
  ctx: Ctx,
  group: SettingsGroup,
  scope: SettingsScope,
  scopeId: string,
  values: Record<string, unknown>,
) {
  if (!group.scopes.includes(scope)) throw new AppError(`${group.label} settings can't be set per ${scope === 'account' ? 'business' : scope}.`);
  if (scope === 'account' && scopeId !== ctx.tenantId) throw new AppError('Wrong business.', 'forbidden');
  const clean = cleanOverrides(group, values);
  const key = and(
    eq(settings.tenantId, ctx.tenantId),
    eq(settings.scope, scope),
    eq(settings.scopeId, scopeId),
    eq(settings.group, group.id),
  );
  if (!Object.keys(clean).length) {
    await ctx.db.delete(settings).where(key);
    return;
  }
  await ctx.db
    .insert(settings)
    .values({ tenantId: ctx.tenantId, scope, scopeId, group: group.id, values: clean, updatedBy: ctx.user?.id ?? null, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [settings.tenantId, settings.scope, settings.scopeId, settings.group],
      set: { values: clean, updatedBy: ctx.user?.id ?? null, updatedAt: new Date() },
    });
}

/** The business's "Business day starts at" (#50, A4): before it, the London clock still counts as the day before. */
export async function dayStartsAt(ctx: Ctx): Promise<string> {
  return (await getSettings(ctx, businessSettings)).dayStartsAt;
}

/** The business's trading day now (or at `at`): what "today" means in its admin, reports and order numbers. */
export async function businessToday(ctx: Ctx, at: Date = new Date()): Promise<string> {
  return businessDate(at, await dayStartsAt(ctx));
}

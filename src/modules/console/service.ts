import { and, asc, eq, inArray } from 'drizzle-orm';
import { inChunks } from '~/server/chunks';
import { brands, businessFeatures, invites, locations, orderStatuses, reasons, settings, taxRates, tenants, users, type BusinessStatus } from '~/db/schema';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import type { Tenant } from '~/modules/tenancy/service';
import { sortWithinKind } from '~/modules/tenancy/defaults';
import { newBusinessDefaults } from '~/modules/platform/service';
import { newOwnerInvite, pendingInvites, retireInvites, type Invite } from '~/modules/staff/invites';
import type { NewBusinessInput } from './inputs';

/**
 * The Console (issue #12, D46) works across every business, so its queries take the database, not a business's `Ctx`.
 * Only Console pages call these: they are signed in as a platform user (middleware).
 */
export interface Owner {
  name: string;
  email: string;
  lastLoginAt: Date | null;
}
export interface BusinessRow {
  tenant: Tenant;
  owners: Owner[];
}

async function ownersOf(db: Db, tenantIds: string[]) {
  if (!tenantIds.length) return [];
  // In parts, under D1's limit of values in one statement (#48, A2); sorted by name across them.
  const rows = await inChunks(tenantIds, (part) =>
    db
      .select({ tenantId: users.tenantId, name: users.name, email: users.email, lastLoginAt: users.lastLoginAt })
      .from(users)
      .where(and(eq(users.role, 'owner'), inArray(users.tenantId, part))),
  );
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export async function listBusinesses(db: Db): Promise<BusinessRow[]> {
  const all = await db.select().from(tenants).orderBy(asc(tenants.name));
  const owners = await ownersOf(db, all.map((t) => t.id));
  return all.map((tenant) => ({
    tenant,
    owners: owners.filter((o) => o.tenantId === tenant.id).map(({ tenantId: _, ...o }) => o),
  }));
}

export interface Business extends BusinessRow {
  invites: Invite[];
}

export async function getBusiness(db: Db, id: string): Promise<Business> {
  const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, id) });
  if (!tenant) throw notFound('Business');
  const owners = (await ownersOf(db, [id])).map(({ tenantId: _, ...o }) => o);
  return { tenant, owners, invites: await pendingInvites(db, id) };
}

/**
 * A new business with everything it needs to work from the first sign-in: its brand (one per business, D35), a
 * location, the order statuses, reasons, VAT rates and settings new businesses start with (Console, Settings), and
 * an invite for its owner. Starts as a trial. Returns the invite token: the link is shown once.
 */
export async function createBusiness(db: Db, input: NewBusinessInput): Promise<{ tenant: Tenant; token: string }> {
  const taken = await db.query.tenants.findFirst({ where: eq(tenants.slug, input.slug) });
  if (taken) throw new AppError('Another business already has that address.', 'conflict');

  const tenantId = crypto.randomUUID();
  const [{ token, row }, defaults] = await Promise.all([
    newOwnerInvite(tenantId, { name: input.ownerName, email: input.ownerEmail }),
    newBusinessDefaults(db),
  ]);
  const updatedAt = new Date();
  const starting = Object.entries(defaults.settings).map(([group, values]) => ({ tenantId, scope: 'account' as const, scopeId: tenantId, group, values, updatedAt }));
  await db.batch([
    db.insert(tenants).values({ id: tenantId, slug: input.slug, name: input.name, status: 'trial' }),
    db.insert(brands).values({ tenantId, slug: input.slug, name: input.name, receiptHeader: input.name, sort: 1 }),
    db.insert(locations).values({ tenantId, name: input.name, sort: 1 }),
    db.insert(orderStatuses).values(defaults.statuses.map((s, i) => ({ tenantId, ...s, sort: i + 1 }))),
    db.insert(taxRates).values(defaults.taxRates.map((t, i) => ({ tenantId, ...t, sort: i + 1 }))),
    db.insert(invites).values(row),
    ...(defaults.reasons.length ? [db.insert(reasons).values(sortWithinKind(defaults.reasons).map((r) => ({ tenantId, ...r })))] : []),
    ...(starting.length ? [db.insert(settings).values(starting)] : []),
    ...(defaults.features.length ? [db.insert(businessFeatures).values(defaults.features.map((feature) => ({ tenantId, feature })))] : []),
  ]);
  const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
  return { tenant: tenant!, token };
}

export async function updateBusinessDetails(db: Db, id: string, input: { status: BusinessStatus; notes: string }): Promise<void> {
  await getBusiness(db, id);
  await db.update(tenants).set(input).where(eq(tenants.id, id));
}

/** A new owner invite link for a business; earlier unused links for the same email stop working. */
export async function inviteOwner(db: Db, tenantId: string, input: { name: string; email: string }): Promise<string> {
  await getBusiness(db, tenantId);
  const { token, row } = await newOwnerInvite(tenantId, input);
  await db.batch([retireInvites(db, tenantId, input.email), db.insert(invites).values(row)]);
  return token;
}

import { and, desc, eq, ne } from 'drizzle-orm';
import { reportProblem } from '~/modules/problems/service';
import { billingAccounts, invoices, tenants } from '~/db/schema';
import { buildReport } from '~/modules/reports/service';
import { getSettings } from '~/modules/settings/service';
import { businessSettings } from '~/modules/settings/groups';
import { platformSetting, savePlatformSetting } from '~/modules/platform/service';
import { ctxForTenant, type Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { notFound } from '~/server/errors';
import { businessDate } from '~/server/time';
import { billedDates, DUE_DAYS, invoiceNumber, monthFigures, previousMonth, type InvoiceStatus, type MonthFigures } from './rules';

/**
 * Billing (#26, D57, D62): how each business is charged (set in the Console), the monthly invoices a scheduled job
 * issues, and what the business's own admin shows. Paying online waits for #23; until then the Console marks
 * invoices paid. Takes the database where the Console or a job works across businesses.
 */

export type BillingAccount = typeof billingAccounts.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;

// ---- Platform: Hatch's VAT rate and the details printed on invoices (kept in the database, never the repo).
export interface PlatformBilling {
  vatBp: number;
  name: string;
  address: string;
  vatNumber: string;
}
const PLATFORM_KEY = 'billing';

export function parsePlatformBilling(value: unknown): PlatformBilling {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const text = (x: unknown) => (typeof x === 'string' ? x : '');
  return {
    vatBp: typeof v.vatBp === 'number' && Number.isInteger(v.vatBp) && v.vatBp >= 0 ? v.vatBp : 0,
    name: text(v.name),
    address: text(v.address),
    vatNumber: text(v.vatNumber),
  };
}

export const platformBilling = async (db: Db) => parsePlatformBilling(await platformSetting(db, PLATFORM_KEY));
export const savePlatformBilling = (db: Db, value: PlatformBilling) => savePlatformSetting(db, PLATFORM_KEY, value);

// ---- A business's terms.
export async function billingAccount(db: Db, tenantId: string): Promise<BillingAccount | null> {
  return (await db.query.billingAccounts.findFirst({ where: eq(billingAccounts.tenantId, tenantId) })) ?? null;
}

export async function saveBillingAccount(db: Db, tenantId: string, input: { on: boolean; feeBp: number; minimumPence: number | null; billFrom: string }) {
  const values = { ...input, updatedAt: new Date() };
  await db
    .insert(billingAccounts)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: billingAccounts.tenantId, set: values });
}

/** Whether the admin shows Billing: billing on, or invoices from before. */
export async function isBilled(db: Db, tenantId: string): Promise<boolean> {
  if ((await billingAccount(db, tenantId))?.on) return true;
  return !!(await db.query.invoices.findFirst({ where: eq(invoices.tenantId, tenantId), columns: { id: true } }));
}

/** Everything paid through Hatch in these business dates, after refunds; test orders and tips left out (D62). */
async function takings(ctx: Ctx, from: string, to: string): Promise<number> {
  return (await buildReport(ctx, { from, to })).netPence;
}

/** This month so far, for the admin: null when the business isn't billed (or billing starts later). */
export async function feeSoFar(ctx: Ctx, now = Date.now()): Promise<{ from: string; to: string; figures: MonthFigures; account: BillingAccount; vatBp: number } | null> {
  const account = await billingAccount(ctx.db, ctx.tenantId);
  if (!account?.on) return null;
  const today = businessDate(new Date(now));
  const dates = billedDates(today.slice(0, 7), account.billFrom);
  if (!dates || dates.from > today) return null;
  const { vatBp } = await platformBilling(ctx.db);
  // The minimum is only known at the month's end, so the running figure is the fee itself (and its VAT).
  const figures = monthFigures(await takings(ctx, dates.from, today), { feeBp: account.feeBp, minimumPence: null, vatBp }, true);
  return { from: dates.from, to: today, figures, account, vatBp };
}

/**
 * How long after a business's day turns into a new month its invoice waits (#48, B6): a late card webhook or the
 * last cash collected after midnight still counts in the month it belongs to.
 */
export const ISSUE_AFTER_MS = 2 * 3_600_000;

/**
 * The scheduled job: last month's invoice for every business billed, once each (a business and month have one
 * invoice, unless the Console voided it: then it's issued again). Runs every 5 minutes, so each business's invoice
 * goes out two hours after its own business day turns into the new month (its "Business day starts at"), and it
 * catches up after an outage. A refund made after an invoice counts in the month it was made, so it's credited on
 * the next invoice (D71).
 */
export async function issueInvoices(db: Db, now = Date.now()): Promise<number> {
  const accounts = await db.select().from(billingAccounts).where(eq(billingAccounts.on, true));
  if (!accounts.length) return 0;
  const platform = await platformBilling(db);
  let issued = 0;
  for (const account of accounts) {
    // One business's failure (bad data, a timeout) is recorded against it and never stops the others' invoices (#48, B5).
    try {
      if (await issueOne(db, account, platform, now)) issued++;
    } catch (e) {
      await reportProblem(db, account.tenantId, 'cron', 'Couldn’t issue last month’s invoice for this business', e);
    }
  }
  return issued;
}

/** One business's invoice for the period, unless it has one or wasn't billed then. True when one was issued. */
async function issueOne(db: Db, account: BillingAccount, platform: Awaited<ReturnType<typeof platformBilling>>, now: number): Promise<boolean> {
  const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, account.tenantId) });
  if (!tenant) return false;
  const ctx = ctxForTenant(db, tenant);
  const { dayStartsAt } = await getSettings(ctx, businessSettings);
  const period = previousMonth(businessDate(new Date(now - ISSUE_AFTER_MS), dayStartsAt));
  const done = await db.query.invoices.findFirst({
    where: and(eq(invoices.tenantId, account.tenantId), eq(invoices.period, period), ne(invoices.status, 'void')),
    columns: { id: true },
  });
  if (done) return false;
  const dates = billedDates(period, account.billFrom);
  if (!dates) return false;
  // A paused business pays its share of what it took, but no minimum (agreed in #25, question 8).
  const minimumPence = tenant.status === 'paused' ? null : account.minimumPence;
  const figures = monthFigures(await takings(ctx, dates.from, dates.to), { feeBp: account.feeBp, minimumPence, vatBp: platform.vatBp }, dates.partMonth);
  const last = await db.select({ number: invoices.number }).from(invoices).orderBy(desc(invoices.number)).limit(1);
  const next = last[0] ? Number(last[0].number.replace(/\D/g, '')) + 1 : 1;
  const issuedAt = new Date(now);
  await db.insert(invoices).values({
    tenantId: account.tenantId,
    number: invoiceNumber(next),
    period,
    fromDate: dates.from,
    toDate: dates.to,
    ...figures,
    feeBp: account.feeBp,
    minimumPence: dates.partMonth ? null : minimumPence,
    vatBp: platform.vatBp,
    issuedAt,
    dueAt: new Date(now + DUE_DAYS * 86_400_000),
    seller: { name: platform.name, address: platform.address, vatNumber: platform.vatNumber },
    buyerName: tenant.name,
  });
  return true;
}

/** A business's invoices, newest first. */
export async function invoicesFor(db: Db, tenantId: string): Promise<Invoice[]> {
  return db.select().from(invoices).where(eq(invoices.tenantId, tenantId)).orderBy(desc(invoices.period));
}

export async function invoiceFor(db: Db, tenantId: string, id: string): Promise<Invoice> {
  const row = await db.query.invoices.findFirst({ where: and(eq(invoices.tenantId, tenantId), eq(invoices.id, id)) });
  if (!row) throw notFound('Invoice');
  return row;
}

/** The Console: paid (by hand, until paying online lands with #23) or void; back to due undoes either. */
export async function setInvoiceStatus(db: Db, tenantId: string, id: string, status: InvoiceStatus, note: string, now = Date.now()) {
  await invoiceFor(db, tenantId, id);
  await db
    .update(invoices)
    .set({ status, note, paidAt: status === 'paid' ? new Date(now) : null })
    .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, id)));
}


import { and, asc, count, eq } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { taxRates, variations } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { notifyTruck } from '~/modules/live/notify';
import { moveItem } from './inputs';

type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];
export type TaxRate = typeof taxRates.$inferSelect;

/** Prices include VAT; the rate decides how much of each price is VAT on receipts and reports. */
const announce = (ctx: Ctx) => notifyTruck(ctx.tenantId, { type: 'menu.changed' });

/** In order; the first is given to new items (Settings, VAT rates). */
export async function listTaxRates(ctx: Ctx): Promise<TaxRate[]> {
  return ctx.db.select().from(taxRates).where(eq(taxRates.tenantId, ctx.tenantId)).orderBy(asc(taxRates.sort), asc(taxRates.name));
}

/** How many sizes use each rate. */
export async function taxRateUse(ctx: Ctx): Promise<Map<string, number>> {
  const rows = await ctx.db
    .select({ id: variations.taxRateId, n: count() })
    .from(variations)
    .where(eq(variations.tenantId, ctx.tenantId))
    .groupBy(variations.taxRateId);
  return new Map(rows.filter((r) => r.id).map((r) => [r.id!, r.n]));
}

export async function saveTaxRate(ctx: Ctx, input: { id?: string | null; name: string; rateBp: number }): Promise<string> {
  const fields = { name: input.name, rateBp: input.rateBp };
  if (input.id) {
    const [row] = await ctx.db
      .update(taxRates)
      .set(fields)
      .where(and(eq(taxRates.tenantId, ctx.tenantId), eq(taxRates.id, input.id)))
      .returning({ id: taxRates.id });
    if (!row) throw notFound('VAT rate');
    await announce(ctx);
    return row.id;
  }
  const all = await listTaxRates(ctx);
  const [row] = await ctx.db.insert(taxRates).values({ tenantId: ctx.tenantId, sort: all.length, ...fields }).returning({ id: taxRates.id });
  await announce(ctx);
  return row!.id;
}

export async function moveTaxRate(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const order = moveItem((await listTaxRates(ctx)).map((r) => r.id), id, direction);
  if (!order) return;
  await ctx.db.batch(order.map((rid, i) => ctx.db.update(taxRates).set({ sort: i }).where(eq(taxRates.id, rid))) as unknown as Batch);
  await announce(ctx);
}

/** Only a rate no size uses can go; past orders keep the VAT they were sold with. */
export async function deleteTaxRate(ctx: Ctx, id: string) {
  const used = (await taxRateUse(ctx)).get(id) ?? 0;
  if (used > 0) throw new AppError(`${used} size${used === 1 ? ' uses' : 's use'} this rate. Move ${used === 1 ? 'it' : 'them'} to another rate first.`, 'conflict');
  const [gone] = await ctx.db.delete(taxRates).where(and(eq(taxRates.tenantId, ctx.tenantId), eq(taxRates.id, id))).returning({ id: taxRates.id });
  if (!gone) throw notFound('VAT rate');
  await announce(ctx);
}

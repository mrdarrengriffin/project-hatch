import { and, asc, count, eq } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { adjustments, reasons, stockMovements, type ReasonKind } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { moveItem } from '~/modules/catalogue/inputs';
import { notifyTruck } from '~/modules/live/notify';
import { listReasons, type Reason } from './adjustments';

type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];

/** The reasons staff pick from (Settings, Reasons), in the words used on screen (docs/structure.md). */
export const REASON_KINDS: { kind: ReasonKind; label: string; help: string }[] = [
  { kind: 'void', label: 'Cancel', help: 'The order isn’t made: money back, or cash due cancelled.' },
  { kind: 'refund', label: 'Refund', help: 'Money back, but the order is still made or kept (a staff meal is a refund).' },
  { kind: 'comp', label: 'Free', help: 'Given free: any money taken goes back.' },
  { kind: 'waste', label: 'Waste', help: 'Stock thrown away (Stock, waste).' },
];

/** Staff must always have a reason to choose for these (the kitchen display offers them). */
const NEEDED: ReadonlySet<ReasonKind> = new Set(['void', 'refund', 'comp']);

// The KDS reloads its reasons on any menu change.
const announce = (ctx: Ctx) => notifyTruck(ctx.tenantId, { type: 'menu.changed' });

export async function saveReason(ctx: Ctx, input: { id?: string | null; kind: ReasonKind; label: string }): Promise<string> {
  if (input.id) {
    const [row] = await ctx.db
      .update(reasons)
      .set({ label: input.label })
      .where(and(eq(reasons.tenantId, ctx.tenantId), eq(reasons.id, input.id)))
      .returning({ id: reasons.id });
    if (!row) throw notFound('Reason');
    await announce(ctx);
    return row.id;
  }
  const same = await listReasons(ctx, input.kind);
  const [row] = await ctx.db.insert(reasons).values({ tenantId: ctx.tenantId, kind: input.kind, label: input.label, sort: same.length }).returning({ id: reasons.id });
  await announce(ctx);
  return row!.id;
}

async function getReason(ctx: Ctx, id: string): Promise<Reason> {
  const r = await ctx.db.query.reasons.findFirst({ where: and(eq(reasons.tenantId, ctx.tenantId), eq(reasons.id, id), eq(reasons.active, true)) });
  if (!r) throw notFound('Reason');
  return r;
}

/** Up or down among the reasons of its kind. */
export async function moveReason(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const r = await getReason(ctx, id);
  const order = moveItem((await listReasons(ctx, r.kind)).map((x) => x.id), id, direction);
  if (!order) return;
  await ctx.db.batch(order.map((rid, i) => ctx.db.update(reasons).set({ sort: i }).where(eq(reasons.id, rid))) as unknown as Batch);
  await announce(ctx);
}

/** Remove a reason. One that past orders or stock records used is kept for their history, just no longer offered. */
export async function removeReason(ctx: Ctx, id: string) {
  const r = await getReason(ctx, id);
  const same = await listReasons(ctx, r.kind);
  if (NEEDED.has(r.kind) && same.length <= 1) {
    const label = REASON_KINDS.find((k) => k.kind === r.kind)!.label.toLowerCase();
    throw new AppError(`Keep at least one ${label} reason: staff choose one each time.`, 'conflict');
  }
  const [[adj], [moves]] = await Promise.all([
    ctx.db.select({ n: count() }).from(adjustments).where(and(eq(adjustments.tenantId, ctx.tenantId), eq(adjustments.reasonId, id))),
    ctx.db.select({ n: count() }).from(stockMovements).where(and(eq(stockMovements.tenantId, ctx.tenantId), eq(stockMovements.reasonId, id))),
  ]);
  if (adj!.n + moves!.n > 0) await ctx.db.update(reasons).set({ active: false }).where(eq(reasons.id, id));
  else await ctx.db.delete(reasons).where(eq(reasons.id, id));
  await announce(ctx);
}

import { and, count, eq } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { orders, orderStatuses } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { moveItem } from '~/modules/catalogue/inputs';
import { notifyTruck } from '~/modules/live/notify';
import { statusProblem, type StatusInput } from './inputs';
import { listStatuses, type OrderStatus } from './service';

type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];

async function announce(ctx: Ctx) {
  // Statuses aren't brand-specific; the KDS reloads on any ordering change.
  await notifyTruck(ctx.tenantId, { type: 'menu.changed' });
}

export async function saveStatus(ctx: Ctx, input: StatusInput): Promise<string> {
  const all = await listStatuses(ctx);
  const fields = { name: input.name, colour: input.colour, alerting: input.alerting, closed: input.closed, customerVisible: input.customerVisible, ready: input.ready && !input.closed };
  const next = input.id ? all.map((s) => (s.id === input.id ? { ...s, ...fields } : s)) : [...all, { ...fields } as OrderStatus];
  if (input.id && !all.some((s) => s.id === input.id)) throw notFound('Order status');
  const problem = statusProblem(next);
  if (problem && all.length > 0) throw new AppError(problem);
  let id = input.id;
  if (id) {
    await ctx.db.update(orderStatuses).set(fields).where(and(eq(orderStatuses.tenantId, ctx.tenantId), eq(orderStatuses.id, id)));
  } else {
    const [row] = await ctx.db.insert(orderStatuses).values({ tenantId: ctx.tenantId, sort: all.length, ...fields }).returning({ id: orderStatuses.id });
    id = row!.id;
  }
  await announce(ctx);
  return id;
}

export async function moveStatus(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const all = await listStatuses(ctx);
  const order = moveItem(all.map((s) => s.id), id, direction);
  if (!order) return;
  await ctx.db.batch(order.map((sid, i) => ctx.db.update(orderStatuses).set({ sort: i }).where(eq(orderStatuses.id, sid))) as unknown as Batch);
  await announce(ctx);
}

/** Only a status no order has ever had can be deleted (history refers to it); rename it instead. */
export async function deleteStatus(ctx: Ctx, id: string) {
  const all = await listStatuses(ctx);
  if (!all.some((s) => s.id === id)) throw notFound('Order status');
  const problem = statusProblem(all.filter((s) => s.id !== id));
  if (problem) throw new AppError(problem);
  const [used] = await ctx.db.select({ n: count() }).from(orders).where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.statusId, id)));
  if (used!.n > 0) throw new AppError('Orders have this order status, so it stays for their history. Rename or recolour it instead.', 'conflict');
  await ctx.db.delete(orderStatuses).where(and(eq(orderStatuses.tenantId, ctx.tenantId), eq(orderStatuses.id, id)));
  const rest = (await listStatuses(ctx)).map((s) => s.id);
  await ctx.db.batch(rest.map((sid, i) => ctx.db.update(orderStatuses).set({ sort: i }).where(eq(orderStatuses.id, sid))) as unknown as Batch);
  await announce(ctx);
}

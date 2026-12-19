import { and, eq, inArray } from 'drizzle-orm';
import { adjustments, orderEvents, orderLineModifiers, orderLines, orders, payments, printJobs, refunds, stockMovements } from '~/db/schema';
import { restockOrder } from '~/modules/inventory/service';
import type { Ctx } from '~/server/context';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { priceBasket, PricingError } from '~/modules/catalogue/pricing/price-basket';
import type { BasketLineInput, Catalog, CatalogItem } from '~/modules/catalogue/pricing/types';
import { collectPayment, payByCash } from '~/modules/payments/service';
import { sessionForOrder } from '~/modules/sessions/service';
import { getSettings } from '~/modules/settings/service';
import { kioskSettings, orderingSettings } from '~/modules/settings/groups';
import { currentBrand } from '~/modules/tenancy/service';
import { createOrder, listKitchenOrders, listStatuses, placeOrder, setStatus } from './service';
import type { Channel } from './schema';

/**
 * Dev only: fill the KDS with believable orders from the real menu (a mix of sizes, extras, quantities, ages,
 * statuses, channels and a couple of cash orders). Nothing is printed and nothing is charged.
 */
const NAMES = ['Sam', 'Priya', 'Jo', 'Alex', 'Mia', 'Tom', 'Kit', 'Omar', '', 'Ruby', 'Dev', ''];

/** A random pick that meets each list's minimum (defaults first) and sometimes adds an optional extra. */
function pickModifiers(item: CatalogItem, rand: () => number): string[] {
  const ids: string[] = [];
  for (const list of item.lists) {
    const open = list.modifiers.filter((m) => !m.soldOut);
    const chosen = open.filter((m) => m.isDefault).slice(0, list.maxSelect);
    for (const m of open) if (chosen.length < list.minSelect && !chosen.includes(m)) chosen.push(m);
    if (chosen.length < list.maxSelect && rand() < 0.35) {
      const extra = open.filter((m) => !chosen.includes(m));
      if (extra.length) chosen.push(extra[Math.floor(rand() * extra.length)]!);
    }
    ids.push(...chosen.map((m) => m.id));
  }
  return ids;
}

function randomBasket(catalog: Catalog, rand: () => number): BasketLineInput[] {
  const options = [...catalog.values()].filter((e) => !e.variation.soldOut);
  const lines: BasketLineInput[] = [];
  const count = 1 + Math.floor(rand() * 4);
  for (let i = 0; i < count && options.length; i++) {
    const { item, variation } = options[Math.floor(rand() * options.length)]!;
    if (lines.some((l) => l.variationId === variation.id)) continue;
    lines.push({ variationId: variation.id, quantity: rand() < 0.75 ? 1 : 2 + Math.floor(rand() * 2), modifierIds: pickModifiers(item, rand) });
  }
  return lines;
}

export async function createSampleOrders(ctx: Ctx, count: number): Promise<number[]> {
  const brand = await currentBrand(ctx);
  const ordering = await getSettings(ctx, orderingSettings, { brandId: brand.id });
  const menu = await loadBrandMenu(ctx, brand.id, ordering.menuId);
  // Open (or reuse) today's shift even if ordering is paused or closed, as a finishing kiosk would.
  const session = await sessionForOrder(ctx, brand.id, { finishing: true });
  const statuses = (await listStatuses(ctx)).filter((s) => !s.closed);
  // Names only when the kiosk asks for one, as real orders would have.
  const { askCustomerName } = await getSettings(ctx, kioskSettings);
  const rand = Math.random;
  const numbers: number[] = [];
  for (let i = 0; i < count; i++) {
    let basket;
    try {
      basket = priceBasket(randomBasket(menu.catalog, rand), menu.catalog, { vatRegistered: !!brand.vatNumber, stock: menu.stock });
    } catch (e) {
      if (e instanceof PricingError) continue; // out of stock or similar: skip this one
      throw e;
    }
    if (!basket.lines.length) continue;
    const channel: Channel = i % 5 === 4 ? 'qr' : 'kiosk';
    const order = await createOrder(ctx, { brandId: brand.id, session, channel, customerName: askCustomerName ? NAMES[i % NAMES.length] : '', basket });
    const placed = i % 4 === 3 ? await payByCash(ctx, order, { print: false }) : await placeOrder(ctx, order.id, 'paid', { print: false });
    // Spread their ages from just now to about 15 minutes, and move the older ones along.
    const minutes = Math.floor(rand() * 16);
    await ctx.db.update(orders).set({ placedAt: new Date(Date.now() - minutes * 60_000) }).where(eq(orders.id, order.id));
    const later = statuses[Math.min(statuses.length - 1, Math.floor(minutes / 6))];
    if (later && later.id !== placed.statusId) await setStatus(ctx, order.id, later.id);
    if (placed.number) numbers.push(placed.number);
  }
  return numbers;
}

/** Dev only: clear the KDS by closing every open ticket (cash marked collected first). History is kept. */
export async function clearKitchen(ctx: Ctx): Promise<number> {
  const brand = await currentBrand(ctx);
  const closed = (await listStatuses(ctx)).find((s) => s.closed);
  if (!closed) return 0;
  let n = 0;
  for (const { order, status } of await listKitchenOrders(ctx, brand.id, 0)) {
    if (status?.closed) continue;
    if (order.paymentState === 'awaiting_cash') await collectPayment(ctx, order.id);
    await setStatus(ctx, order.id, closed.id);
    n++;
  }
  return n;
}

/**
 * Dev only: delete orders for good (by number, on a business date), with everything that hangs off them. Their stock
 * is put back first. For clearing out sample orders; never for real ones.
 */
export async function deleteOrders(ctx: Ctx, businessDate: string, numbers: number[]): Promise<number> {
  const rows = await ctx.db
    .select({ id: orders.id, brandId: orders.brandId })
    .from(orders)
    .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.businessDate, businessDate), inArray(orders.number, numbers)));
  for (const { id, brandId } of rows) {
    await restockOrder(ctx, brandId, id, 'void_restock');
    const lineIds = (await ctx.db.select({ id: orderLines.id }).from(orderLines).where(eq(orderLines.orderId, id))).map((l) => l.id);
    const paymentIds = (await ctx.db.select({ id: payments.id }).from(payments).where(eq(payments.orderId, id))).map((p) => p.id);
    await ctx.db.batch([
      ctx.db.delete(refunds).where(inArray(refunds.paymentId, paymentIds.length ? paymentIds : [''])),
      ctx.db.delete(payments).where(eq(payments.orderId, id)),
      ctx.db.delete(adjustments).where(eq(adjustments.orderId, id)),
      ctx.db.delete(orderLineModifiers).where(inArray(orderLineModifiers.lineId, lineIds.length ? lineIds : [''])),
      ctx.db.delete(orderLines).where(eq(orderLines.orderId, id)),
      ctx.db.delete(orderEvents).where(eq(orderEvents.orderId, id)),
      ctx.db.delete(printJobs).where(eq(printJobs.orderId, id)),
      ctx.db.delete(stockMovements).where(eq(stockMovements.orderId, id)),
      ctx.db.delete(orders).where(eq(orders.id, id)),
    ]);
  }
  return rows.length;
}

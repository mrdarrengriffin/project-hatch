import { and, eq, inArray } from 'drizzle-orm';
import { adjustments, orderEvents, orderLineModifiers, orderLines, orders, payments, printJobs, refunds, slotBookings, stockMovements, waitModels } from '~/db/schema';
import { businessDate, fromLondonInput } from '~/server/time';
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
      ctx.db.delete(slotBookings).where(eq(slotBookings.orderId, id)),
      ctx.db.delete(stockMovements).where(eq(stockMovements.orderId, id)),
      ctx.db.delete(orders).where(eq(orders.id, id)),
    ]);
  }
  return rows.length;
}

/** Marks sample-history orders, so they can be found and deleted again. */
export const SAMPLE_HISTORY = 'sample-history';

/**
 * Dev only (#16): weeks of finished lunchtime orders for the current brand, so the waiting time has something to learn
 * from. Made up: orders arrive around a lunchtime peak (busier on Saturdays), and the kitchen makes them one after
 * another, so waits grow with the queue. Paid by card, one dish each, already collected; nothing printed or counted.
 * Tagged `sample-history` and removed by `deleteSampleHistory`.
 */
export async function createSampleHistory(ctx: Ctx, days: number, now = Date.now()): Promise<number> {
  const brand = await currentBrand(ctx);
  const ordering = await getSettings(ctx, orderingSettings, { brandId: brand.id });
  const menu = await loadBrandMenu(ctx, brand.id, ordering.menuId);
  const dishes = [...menu.catalog.values()];
  const statuses = await listStatuses(ctx);
  const first = statuses.find((s) => !s.closed);
  const ready = statuses.filter((s) => !s.closed).at(-1);
  const collected = statuses.find((s) => s.closed);
  if (!dishes.length || !first || !ready || !collected) return 0;
  const rand = Math.random;
  let made = 0;
  for (let d = days; d >= 1; d--) {
    const day = new Date(now - d * 86_400_000);
    const date = businessDate(day);
    if (day.getUTCDay() === 0) continue; // closed on Sundays
    const busy = day.getUTCDay() === 6 ? 2 : 1;
    // Arrivals from 11:00 to 14:00 London, thickest around 12:00.
    const open = fromLondonInput(`${date}T11:00`)!;
    const placedTimes: number[] = [];
    for (let m = 0; m < 180; m++) {
      const perMinute = busy * 0.6 * Math.exp(-(((m - 60) / 45) ** 2));
      if (rand() < perMinute) placedTimes.push(open + m * 60_000 + Math.floor(rand() * 60_000));
      if (rand() < perMinute / 3) placedTimes.push(open + m * 60_000 + Math.floor(rand() * 60_000));
    }
    placedTimes.sort((a, b) => a - b);
    let kitchenFree = 0;
    const rows: { order: typeof orders.$inferInsert; line: typeof orderLines.$inferInsert; payment: typeof payments.$inferInsert; events: (typeof orderEvents.$inferInsert)[] }[] = [];
    placedTimes.forEach((placedAt, i) => {
      // Cooking takes a few minutes; the kitchen finishes one order about every minute.
      const cooked = placedAt + (3 + rand() * 2) * 60_000;
      const readyAt = Math.max(cooked, kitchenFree + (0.6 + rand() * 0.8) * 60_000);
      kitchenFree = readyAt;
      const { item, variation } = dishes[Math.floor(rand() * dishes.length)]!;
      const id = crypto.randomUUID();
      const pence = variation.pricePence;
      rows.push({
        order: { id, tenantId: ctx.tenantId, brandId: brand.id, channel: 'kiosk', deviceId: SAMPLE_HISTORY, number: 500 + i, businessDate: date, statusId: collected.id, paymentState: 'paid', subtotalPence: pence, totalPence: pence, placedAt: new Date(placedAt), statusChangedAt: new Date(readyAt + 120_000) },
        line: { tenantId: ctx.tenantId, orderId: id, itemId: item.id, variationId: variation.id, itemName: item.name, variationName: variation.name, quantity: 1, unitPence: pence, linePence: pence },
        payment: { tenantId: ctx.tenantId, brandId: brand.id, orderId: id, tender: 'card_terminal', amountPence: pence, state: 'completed', provider: 'simulator' },
        events: [
          { tenantId: ctx.tenantId, orderId: id, kind: 'placed', at: new Date(placedAt) },
          { tenantId: ctx.tenantId, orderId: id, kind: 'status_changed', data: { from: first.id, to: ready.id }, at: new Date(readyAt) },
          { tenantId: ctx.tenantId, orderId: id, kind: 'status_changed', data: { from: ready.id, to: collected.id }, at: new Date(readyAt + 120_000) },
        ],
      });
    });
    // D1 allows 100 values per statement: an order row has about 25.
    for (let i = 0; i < rows.length; i += 3) {
      const chunk = rows.slice(i, i + 3);
      await ctx.db.batch([
        ctx.db.insert(orders).values(chunk.map((r) => r.order)),
        ctx.db.insert(orderLines).values(chunk.map((r) => r.line)),
        ctx.db.insert(payments).values(chunk.map((r) => r.payment)),
        ctx.db.insert(orderEvents).values(chunk.flatMap((r) => r.events)),
      ]);
    }
    made += rows.length;
  }
  return made;
}

/** Dev only: delete every sample-history order and what hangs off it. */
export async function deleteSampleHistory(ctx: Ctx): Promise<number> {
  const ids = (await ctx.db.select({ id: orders.id }).from(orders).where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.deviceId, SAMPLE_HISTORY)))).map((o) => o.id);
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const lineIds = (await ctx.db.select({ id: orderLines.id }).from(orderLines).where(inArray(orderLines.orderId, chunk))).map((l) => l.id);
    await ctx.db.batch([
      ctx.db.delete(orderLineModifiers).where(inArray(orderLineModifiers.lineId, lineIds.length ? lineIds : [''])),
      ctx.db.delete(orderLines).where(inArray(orderLines.orderId, chunk)),
      ctx.db.delete(payments).where(inArray(payments.orderId, chunk)),
      ctx.db.delete(orderEvents).where(inArray(orderEvents.orderId, chunk)),
      ctx.db.delete(slotBookings).where(inArray(slotBookings.orderId, chunk)),
      ctx.db.delete(orders).where(inArray(orders.id, chunk)),
    ]);
  }
  await ctx.db.delete(waitModels).where(eq(waitModels.tenantId, ctx.tenantId));
  return ids.length;
}

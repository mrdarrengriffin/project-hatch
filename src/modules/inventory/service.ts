import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { inChunks } from '~/server/chunks';
import { hasFeature } from '~/modules/features/service';
import type { BatchItem } from 'drizzle-orm/batch';
import {
  ingredients,
  modifierRecipes,
  modifiers,
  reasons,
  stockLevels,
  stockMovements,
  variationRecipes,
  variations,
  type StockMovementKind,
} from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { notifyTruck } from '~/modules/live/notify';
import type { IngredientInput, MovementInput, RecipeLineInput } from './inputs';
import { crossedLowStock, type StockUse } from './stock';
import { reportProblem } from '~/modules/problems/service';
import { log } from '~/server/log';

export type Ingredient = typeof ingredients.$inferSelect;
type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];

// ---------- Ingredients ----------

export async function listIngredients(ctx: Ctx): Promise<Ingredient[]> {
  return ctx.db
    .select()
    .from(ingredients)
    .where(and(eq(ingredients.tenantId, ctx.tenantId), eq(ingredients.archived, false)))
    .orderBy(asc(ingredients.name));
}

export async function saveIngredient(ctx: Ctx, input: IngredientInput): Promise<string> {
  const values = { name: input.name, unit: input.unit, unitCostPence: input.unitCost, lowStockAt: input.lowStockAt };
  if (input.id) {
    const res = await ctx.db
      .update(ingredients)
      .set(values)
      .where(and(eq(ingredients.tenantId, ctx.tenantId), eq(ingredients.id, input.id)))
      .returning({ id: ingredients.id });
    if (!res.length) throw notFound('Ingredient');
    return input.id;
  }
  const [row] = await ctx.db.insert(ingredients).values({ tenantId: ctx.tenantId, ...values }).returning({ id: ingredients.id });
  return row!.id;
}

/** Archive, so past movements and reports keep their name; recipes using it are removed. */
export async function archiveIngredient(ctx: Ctx, id: string) {
  const t = ctx.tenantId;
  const [res] = await ctx.db.batch([
    ctx.db.update(ingredients).set({ archived: true }).where(and(eq(ingredients.tenantId, t), eq(ingredients.id, id))).returning({ id: ingredients.id }),
    ctx.db.delete(variationRecipes).where(and(eq(variationRecipes.tenantId, t), eq(variationRecipes.ingredientId, id))),
    ctx.db.delete(modifierRecipes).where(and(eq(modifierRecipes.tenantId, t), eq(modifierRecipes.ingredientId, id))),
  ]);
  if (!res.length) throw notFound('Ingredient');
}

// ---------- Recipes ----------

export interface RecipeRow {
  ingredientId: string;
  name: string;
  unit: Ingredient['unit'];
  qty: number;
}

export async function recipeFor(ctx: Ctx, target: 'variation' | 'modifier', targetId: string): Promise<RecipeRow[]> {
  const table = target === 'variation' ? variationRecipes : modifierRecipes;
  const key = target === 'variation' ? variationRecipes.variationId : modifierRecipes.modifierId;
  return ctx.db
    .select({ ingredientId: table.ingredientId, name: ingredients.name, unit: ingredients.unit, qty: table.qty })
    .from(table)
    .innerJoin(ingredients, eq(ingredients.id, table.ingredientId))
    .where(and(eq(table.tenantId, ctx.tenantId), eq(key, targetId)))
    .orderBy(asc(ingredients.name));
}

/** Recipes for many targets at once (the item editor shows every variation's). */
export async function recipesFor(ctx: Ctx, target: 'variation' | 'modifier', ids: string[]): Promise<Map<string, RecipeRow[]>> {
  const out = new Map<string, RecipeRow[]>();
  if (!ids.length) return out;
  const table = target === 'variation' ? variationRecipes : modifierRecipes;
  const key = target === 'variation' ? variationRecipes.variationId : modifierRecipes.modifierId;
  // In parts, under D1's limit of values in one statement (#48, A2); by ingredient name across them.
  const rows = (
    await inChunks(ids, (part) =>
      ctx.db
        .select({ targetId: key, ingredientId: table.ingredientId, name: ingredients.name, unit: ingredients.unit, qty: table.qty })
        .from(table)
        .innerJoin(ingredients, eq(ingredients.id, table.ingredientId))
        .where(and(eq(table.tenantId, ctx.tenantId), inArray(key, part))),
    )
  ).sort((a, b) => a.name.localeCompare(b.name));
  for (const { targetId, ...r } of rows) out.set(targetId, [...(out.get(targetId) ?? []), r]);
  return out;
}

async function assertTarget(ctx: Ctx, target: 'variation' | 'modifier', targetId: string) {
  const table = target === 'variation' ? variations : modifiers;
  const row = await ctx.db.select({ id: table.id }).from(table).where(and(eq(table.tenantId, ctx.tenantId), eq(table.id, targetId)));
  if (!row.length) throw notFound(target === 'variation' ? 'Size' : 'Option');
}

export async function setRecipeLine(ctx: Ctx, input: RecipeLineInput) {
  await assertTarget(ctx, input.target, input.targetId);
  const ing = await ctx.db.select({ id: ingredients.id }).from(ingredients).where(and(eq(ingredients.tenantId, ctx.tenantId), eq(ingredients.id, input.ingredientId)));
  if (!ing.length) throw notFound('Ingredient');
  if (input.target === 'variation') {
    await ctx.db
      .insert(variationRecipes)
      .values({ tenantId: ctx.tenantId, variationId: input.targetId, ingredientId: input.ingredientId, qty: input.qty })
      .onConflictDoUpdate({ target: [variationRecipes.variationId, variationRecipes.ingredientId], set: { qty: input.qty } });
  } else {
    await ctx.db
      .insert(modifierRecipes)
      .values({ tenantId: ctx.tenantId, modifierId: input.targetId, ingredientId: input.ingredientId, qty: input.qty })
      .onConflictDoUpdate({ target: [modifierRecipes.modifierId, modifierRecipes.ingredientId], set: { qty: input.qty } });
  }
}

export async function removeRecipeLine(ctx: Ctx, input: { target: 'variation' | 'modifier'; targetId: string; ingredientId: string }) {
  if (input.target === 'variation') {
    await ctx.db
      .delete(variationRecipes)
      .where(and(eq(variationRecipes.tenantId, ctx.tenantId), eq(variationRecipes.variationId, input.targetId), eq(variationRecipes.ingredientId, input.ingredientId)));
  } else {
    await ctx.db
      .delete(modifierRecipes)
      .where(and(eq(modifierRecipes.tenantId, ctx.tenantId), eq(modifierRecipes.modifierId, input.targetId), eq(modifierRecipes.ingredientId, input.ingredientId)));
  }
}

// ---------- Truck stock ----------

export interface StockRow {
  ingredientId: string;
  name: string;
  unit: Ingredient['unit'];
  lowStockAt: number | null;
  /** Null = not tracked on this truck. */
  quantity: number | null;
}

/** Every ingredient with this truck's quantity (null where it isn't tracked). */
export async function listStock(ctx: Ctx, brandId: string): Promise<StockRow[]> {
  // Without stock tracking (D58) there are no counts to show or warn about.
  if (!(await hasFeature(ctx, 'stock'))) return [];
  const [ings, levels] = await ctx.db.batch([
    ctx.db.select().from(ingredients).where(and(eq(ingredients.tenantId, ctx.tenantId), eq(ingredients.archived, false))).orderBy(asc(ingredients.name)),
    ctx.db.select().from(stockLevels).where(and(eq(stockLevels.tenantId, ctx.tenantId), eq(stockLevels.brandId, brandId))),
  ]);
  return ings.map((i) => ({
    ingredientId: i.id,
    name: i.name,
    unit: i.unit,
    lowStockAt: i.lowStockAt,
    quantity: levels.find((l) => l.ingredientId === i.id)?.quantity ?? null,
  }));
}

/** Append a movement and apply it to the level, in one batch. */
function movementWrites(ctx: Ctx, brandId: string, ingredientId: string, delta: number, kind: StockMovementKind, extra: { orderId?: string; reasonId?: string | null; note?: string } = {}) {
  return [
    ctx.db
      .insert(stockMovements)
      .values({ tenantId: ctx.tenantId, brandId, ingredientId, delta, kind, orderId: extra.orderId, reasonId: extra.reasonId ?? null, note: extra.note ?? '', userId: ctx.user?.id ?? null, at: new Date() }),
    ctx.db
      .insert(stockLevels)
      .values({ tenantId: ctx.tenantId, brandId, ingredientId, quantity: delta })
      .onConflictDoUpdate({ target: [stockLevels.brandId, stockLevels.ingredientId], set: { quantity: sql`${stockLevels.quantity} + ${delta}` } }),
  ] as const;
}

/**
 * Staff counts. Each changed row becomes a `count` movement for the difference; a blank count stops tracking
 * the ingredient on this truck.
 */
export async function setCounts(ctx: Ctx, brandId: string, ids: string[], quantities: (number | null)[]) {
  const current = new Map((await listStock(ctx, brandId)).map((r) => [r.ingredientId, r]));
  const writes: BatchItem<'sqlite'>[] = [];
  ids.forEach((id, i) => {
    const row = current.get(id);
    if (!row) throw notFound('Ingredient');
    const next = quantities[i]!;
    if (next === null) {
      if (row.quantity !== null) writes.push(ctx.db.delete(stockLevels).where(and(eq(stockLevels.brandId, brandId), eq(stockLevels.ingredientId, id), eq(stockLevels.tenantId, ctx.tenantId))));
      return;
    }
    const delta = next - (row.quantity ?? 0);
    if (row.quantity === null) {
      writes.push(ctx.db.insert(stockLevels).values({ tenantId: ctx.tenantId, brandId, ingredientId: id, quantity: 0 }));
    }
    if (delta !== 0) writes.push(...movementWrites(ctx, brandId, id, delta, 'count'));
  });
  if (writes.length) await ctx.db.batch(writes as Batch);
}

export async function recordMovement(ctx: Ctx, input: MovementInput) {
  if (input.kind === 'waste' && !input.reasonId) throw new AppError('Choose a reason for the waste.');
  // Both ids come from the browser: only this business's own.
  const [ing, reason] = await Promise.all([
    ctx.db.query.ingredients.findFirst({ where: and(eq(ingredients.tenantId, ctx.tenantId), eq(ingredients.id, input.ingredientId)), columns: { id: true } }),
    input.reasonId ? ctx.db.query.reasons.findFirst({ where: and(eq(reasons.tenantId, ctx.tenantId), eq(reasons.id, input.reasonId)), columns: { id: true } }) : null,
  ]);
  if (!ing) throw notFound('Ingredient');
  if (input.reasonId && !reason) throw notFound('Reason');
  const delta = input.kind === 'waste' ? -input.qty : input.qty;
  await ctx.db.batch([...movementWrites(ctx, input.brandId, input.ingredientId, delta, input.kind, { reasonId: input.reasonId, note: input.note })] as Batch);
}

/**
 * Take an order's stock when it reaches the kitchen. The payment is already approved, so a level may go below
 * zero if two kiosks sold the last one at once: logged, never an error. Never throws.
 */
export async function takeOrderStock(ctx: Ctx, brandId: string, orderId: string, used: readonly StockUse[]) {
  if (!used.length) return;
  try {
    await ctx.db.batch(used.flatMap((u) => movementWrites(ctx, brandId, u.ingredientId, -u.qty, 'sale', { orderId })) as unknown as Batch);
    const after = await ctx.db
      .select({ ingredientId: stockLevels.ingredientId, quantity: stockLevels.quantity, lowStockAt: ingredients.lowStockAt, name: ingredients.name, unit: ingredients.unit })
      .from(stockLevels)
      .innerJoin(ingredients, eq(ingredients.id, stockLevels.ingredientId))
      .where(and(eq(stockLevels.tenantId, ctx.tenantId), eq(stockLevels.brandId, brandId), inArray(stockLevels.ingredientId, used.map((u) => u.ingredientId))));
    for (const a of after) if (a.quantity < 0) log.warn('Stock below zero after an order', { orderId, ingredient: a.name, quantity: a.quantity });
    const low = crossedLowStock(after, new Map(used.map((u) => [u.ingredientId, u.qty])));
    await notifyTruck(ctx.tenantId, { type: 'menu.changed' });
    if (low.length) {
      await notifyTruck(ctx.tenantId, {
        type: 'stock.low',
        brandId,
        items: after.filter((a) => low.includes(a.ingredientId)).map((a) => ({ name: a.name, quantity: a.quantity, unit: a.unit })),
      });
    }
  } catch (error) {
    await reportProblem(ctx.db, ctx.tenantId, 'stock', `Taking stock for order ${orderId} failed`, error);
  }
}

/**
 * Orders booked for a later day (#58) take their stock when that day opens, once. One booked for the same day took it
 * then, so an order that already has a sale on the ledger is passed over. Never throws.
 */
export async function takeBookedStock(ctx: Ctx, brandId: string, booked: readonly { id: string; stockUsed: readonly StockUse[] }[]) {
  const using = booked.filter((o) => o.stockUsed.length);
  if (!using.length) return;
  try {
    const taken = new Set(
      (await inChunks(using.map((o) => o.id), (ids) => ctx.db.select({ orderId: stockMovements.orderId }).from(stockMovements).where(and(eq(stockMovements.tenantId, ctx.tenantId), inArray(stockMovements.orderId, ids))))).map((m) => m.orderId),
    );
    for (const o of using) if (!taken.has(o.id)) await takeOrderStock(ctx, brandId, o.id, o.stockUsed);
  } catch (error) {
    await reportProblem(ctx.db, ctx.tenantId, 'stock', 'Taking stock for booked orders failed', error);
  }
}

/** Put back what an order took (void, or a refund with restock). Only once per order. */
export async function restockOrder(ctx: Ctx, brandId: string, orderId: string, kind: 'void_restock' | 'refund_restock') {
  const moves = await ctx.db
    .select()
    .from(stockMovements)
    .where(and(eq(stockMovements.tenantId, ctx.tenantId), eq(stockMovements.orderId, orderId)));
  if (moves.some((m) => m.kind === 'void_restock' || m.kind === 'refund_restock')) return;
  const sales = moves.filter((m) => m.kind === 'sale');
  if (!sales.length) return;
  await ctx.db.batch(sales.flatMap((m) => movementWrites(ctx, brandId, m.ingredientId, -m.delta, kind, { orderId })) as unknown as Batch);
  await notifyTruck(ctx.tenantId, { type: 'menu.changed' });
}

export async function listMovements(ctx: Ctx, brandId: string, limit = 200) {
  return ctx.db
    .select({ movement: stockMovements, name: ingredients.name, unit: ingredients.unit })
    .from(stockMovements)
    .innerJoin(ingredients, eq(ingredients.id, stockMovements.ingredientId))
    .where(and(eq(stockMovements.tenantId, ctx.tenantId), eq(stockMovements.brandId, brandId)))
    .orderBy(desc(stockMovements.at), desc(stockMovements.id))
    .limit(limit);
}

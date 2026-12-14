import { and, asc, eq, inArray } from 'drizzle-orm';
import { optionStock, options, products, productStock, stockItems } from '~/db/schema';
import type { Db } from '~/server/db';
import { AppError } from '~/server/errors';
import type { RecipeLineInput, StockItemInput } from '~/modules/inventory/inputs';

export type StockItem = typeof stockItems.$inferSelect;

export async function listStockItems(db: Db, tenantId: string): Promise<StockItem[]> {
  return db.select().from(stockItems).where(eq(stockItems.tenantId, tenantId)).orderBy(asc(stockItems.name));
}

export async function saveStockItem(db: Db, tenantId: string, input: StockItemInput): Promise<string> {
  const fields = { name: input.name, unit: input.unit, lowStockAt: input.lowStockAt };
  if (!input.id) {
    const [row] = await db.insert(stockItems).values({ tenantId, ...fields }).returning({ id: stockItems.id });
    return row!.id;
  }
  const res = await db
    .update(stockItems)
    .set(fields)
    .where(and(eq(stockItems.tenantId, tenantId), eq(stockItems.id, input.id)))
    .returning({ id: stockItems.id });
  if (!res.length) throw new AppError('Stock item not found.', 'not_found');
  return input.id;
}

/** Removes the item from every recipe too: whatever used it becomes unlimited for that item. */
export async function deleteStockItem(db: Db, tenantId: string, id: string) {
  const [, , deleted] = await db.batch([
    db.delete(productStock).where(and(eq(productStock.tenantId, tenantId), eq(productStock.stockItemId, id))),
    db.delete(optionStock).where(and(eq(optionStock.tenantId, tenantId), eq(optionStock.stockItemId, id))),
    db
      .delete(stockItems)
      .where(and(eq(stockItems.tenantId, tenantId), eq(stockItems.id, id)))
      .returning({ id: stockItems.id }),
  ]);
  if (!deleted.length) throw new AppError('Stock item not found.', 'not_found');
}

/** Set counts (e.g. at the start of service), in one batch. Unknown ids are ignored. */
export async function setCounts(db: Db, tenantId: string, ids: string[], quantities: number[]) {
  const updates = ids.map((id, i) =>
    db
      .update(stockItems)
      .set({ quantity: quantities[i]! })
      .where(and(eq(stockItems.tenantId, tenantId), eq(stockItems.id, id))),
  );
  const [first, ...rest] = updates;
  if (first) await db.batch([first, ...rest]);
}

export interface RecipeRow {
  stockItemId: string;
  name: string;
  unit: StockItem['unit'];
  qty: number;
}

export async function productRecipe(db: Db, tenantId: string, productId: string): Promise<RecipeRow[]> {
  return db
    .select({ stockItemId: stockItems.id, name: stockItems.name, unit: stockItems.unit, qty: productStock.qty })
    .from(productStock)
    .innerJoin(stockItems, eq(stockItems.id, productStock.stockItemId))
    .where(and(eq(productStock.tenantId, tenantId), eq(productStock.productId, productId)))
    .orderBy(asc(stockItems.name));
}

/** Recipes for several options (a group's), by option id. */
export async function optionRecipes(db: Db, tenantId: string, optionIds: string[]): Promise<Map<string, RecipeRow[]>> {
  const map = new Map<string, RecipeRow[]>();
  if (!optionIds.length) return map;
  const rows = await db
    .select({
      optionId: optionStock.optionId,
      stockItemId: stockItems.id,
      name: stockItems.name,
      unit: stockItems.unit,
      qty: optionStock.qty,
    })
    .from(optionStock)
    .innerJoin(stockItems, eq(stockItems.id, optionStock.stockItemId))
    .where(and(eq(optionStock.tenantId, tenantId), inArray(optionStock.optionId, optionIds)))
    .orderBy(asc(stockItems.name));
  for (const { optionId, ...row } of rows) map.set(optionId, [...(map.get(optionId) ?? []), row]);
  return map;
}

async function assertOwned(db: Db, tenantId: string, kind: 'product' | 'option', ownerId: string, stockItemId: string) {
  const owner =
    kind === 'product'
      ? db.select({ id: products.id }).from(products).where(and(eq(products.tenantId, tenantId), eq(products.id, ownerId)))
      : db.select({ id: options.id }).from(options).where(and(eq(options.tenantId, tenantId), eq(options.id, ownerId)));
  const [[o], [item]] = await db.batch([
    owner,
    db.select({ id: stockItems.id }).from(stockItems).where(and(eq(stockItems.tenantId, tenantId), eq(stockItems.id, stockItemId))),
  ]);
  if (!o) throw new AppError(kind === 'product' ? 'Product not found.' : 'Option not found.', 'not_found');
  if (!item) throw new AppError('Stock item not found.', 'not_found');
}

/** Add or change one recipe line. */
export async function setRecipeLine(db: Db, tenantId: string, input: RecipeLineInput) {
  await assertOwned(db, tenantId, input.kind, input.ownerId, input.stockItemId);
  if (input.kind === 'product') {
    await db
      .insert(productStock)
      .values({ tenantId, productId: input.ownerId, stockItemId: input.stockItemId, qty: input.qty })
      .onConflictDoUpdate({ target: [productStock.productId, productStock.stockItemId], set: { qty: input.qty } });
  } else {
    await db
      .insert(optionStock)
      .values({ tenantId, optionId: input.ownerId, stockItemId: input.stockItemId, qty: input.qty })
      .onConflictDoUpdate({ target: [optionStock.optionId, optionStock.stockItemId], set: { qty: input.qty } });
  }
}

export async function removeRecipeLine(
  db: Db,
  tenantId: string,
  input: { kind: 'product' | 'option'; ownerId: string; stockItemId: string },
) {
  if (input.kind === 'product') {
    await db
      .delete(productStock)
      .where(
        and(
          eq(productStock.tenantId, tenantId),
          eq(productStock.productId, input.ownerId),
          eq(productStock.stockItemId, input.stockItemId),
        ),
      );
  } else {
    await db
      .delete(optionStock)
      .where(
        and(
          eq(optionStock.tenantId, tenantId),
          eq(optionStock.optionId, input.ownerId),
          eq(optionStock.stockItemId, input.stockItemId),
        ),
      );
  }
}

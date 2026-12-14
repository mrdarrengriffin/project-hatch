import { and, asc, count, eq, inArray, max, ne } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { categories, optionGroups, optionStock, options, productOptionGroups, products, productStock } from '../../db/schema';
import type { Db } from '../db';
import {
  defaultsProblem,
  moveItem,
  type OptionGroupInput,
  type OptionInput,
  type ProductInput,
} from './validation';

/** A rule the owner broke (shown to them), or something that isn't theirs / doesn't exist. */
export class MenuError extends Error {
  constructor(
    message: string,
    readonly code: 'not_found' | 'conflict' | 'invalid' = 'invalid',
  ) {
    super(message);
  }
}

type Direction = 'up' | 'down';
type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];

const notFound = (what: string) => new MenuError(`${what} not found.`, 'not_found');

// ---------- Reads for the admin pages ----------

export async function listCategories(db: Db, tenantId: string) {
  return listCategoriesQuery(db, tenantId);
}

export async function listProducts(db: Db, tenantId: string) {
  return db.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.sort));
}

export async function getProduct(db: Db, tenantId: string, id: string) {
  const [row] = await db
    .select()
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.id, id)));
  return row ?? null;
}

/** Option groups with their options, by name. */
export async function listGroups(db: Db, tenantId: string) {
  const [groups, opts, links] = await db.batch([
    db.select().from(optionGroups).where(eq(optionGroups.tenantId, tenantId)).orderBy(asc(optionGroups.name)),
    db.select().from(options).where(eq(options.tenantId, tenantId)).orderBy(asc(options.sort)),
    db.select().from(productOptionGroups).where(eq(productOptionGroups.tenantId, tenantId)),
  ]);
  return groups.map((g) => ({
    ...g,
    options: opts.filter((o) => o.groupId === g.id),
    productCount: links.filter((l) => l.groupId === g.id).length,
  }));
}

export async function getGroup(db: Db, tenantId: string, id: string) {
  const [[group], opts] = await db.batch([
    db.select().from(optionGroups).where(and(eq(optionGroups.tenantId, tenantId), eq(optionGroups.id, id))),
    db
      .select()
      .from(options)
      .where(and(eq(options.tenantId, tenantId), eq(options.groupId, id)))
      .orderBy(asc(options.sort)),
  ]);
  return group ? { ...group, options: opts } : null;
}

/** Group ids linked to a product, in display order. */
export async function productGroupIds(db: Db, tenantId: string, productId: string): Promise<string[]> {
  const rows = await db
    .select({ groupId: productOptionGroups.groupId })
    .from(productOptionGroups)
    .where(and(eq(productOptionGroups.tenantId, tenantId), eq(productOptionGroups.productId, productId)))
    .orderBy(asc(productOptionGroups.sort));
  return rows.map((r) => r.groupId);
}

// ---------- Categories ----------

export async function saveCategory(db: Db, tenantId: string, input: { id?: string | null; name: string }) {
  if (input.id) {
    const res = await db
      .update(categories)
      .set({ name: input.name })
      .where(and(eq(categories.tenantId, tenantId), eq(categories.id, input.id)))
      .returning({ id: categories.id });
    if (!res.length) throw notFound('Category');
    return res[0].id;
  }
  const [{ top }] = await db
    .select({ top: max(categories.sort) })
    .from(categories)
    .where(eq(categories.tenantId, tenantId));
  const [row] = await db
    .insert(categories)
    .values({ tenantId, name: input.name, sort: (top ?? -1) + 1 })
    .returning({ id: categories.id });
  return row.id;
}

export async function deleteCategory(db: Db, tenantId: string, id: string) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.categoryId, id)));
  if (n > 0) throw new MenuError('Move or delete the products in this category first.', 'conflict');
  const res = await db
    .delete(categories)
    .where(and(eq(categories.tenantId, tenantId), eq(categories.id, id)))
    .returning({ id: categories.id });
  if (!res.length) throw notFound('Category');
}

export async function moveCategory(db: Db, tenantId: string, id: string, direction: Direction) {
  const rows = await listCategories(db, tenantId);
  await applyOrder(db, rows.map((r) => r.id), id, direction, (rowId, sort) =>
    db.update(categories).set({ sort }).where(and(eq(categories.tenantId, tenantId), eq(categories.id, rowId))),
  );
}

// ---------- Products ----------

async function assertCategory(db: Db, tenantId: string, categoryId: string) {
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.tenantId, tenantId), eq(categories.id, categoryId)));
  if (!row) throw notFound('Category');
}

async function nextProductSort(db: Db, tenantId: string, categoryId: string) {
  const [{ top }] = await db
    .select({ top: max(products.sort) })
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.categoryId, categoryId)));
  return (top ?? -1) + 1;
}

/**
 * Create or update a product. `imageKey` is the new photo's key (already stored), null to remove the
 * photo, or undefined to keep it. Returns the product id and the replaced photo's key, for deletion.
 */
export async function saveProduct(
  db: Db,
  tenantId: string,
  input: Omit<ProductInput, 'image' | 'removeImage'>,
  imageKey: string | null | undefined,
): Promise<{ id: string; oldImageKey: string | null }> {
  await assertCategory(db, tenantId, input.categoryId);
  const fields = {
    categoryId: input.categoryId,
    name: input.name,
    description: input.description,
    pricePence: input.price,
    allergens: [...new Set(input.allergens)],
    tags: [...new Set(input.tags)],
    badge: input.badge,
    soldOut: input.soldOut,
  };

  if (!input.id) {
    const [row] = await db
      .insert(products)
      .values({
        tenantId,
        ...fields,
        imageKey: imageKey ?? null,
        sort: await nextProductSort(db, tenantId, input.categoryId),
      })
      .returning({ id: products.id });
    return { id: row.id, oldImageKey: null };
  }

  const existing = await getProduct(db, tenantId, input.id);
  if (!existing) throw notFound('Product');
  const moved = existing.categoryId !== input.categoryId;
  await db
    .update(products)
    .set({
      ...fields,
      ...(imageKey !== undefined && { imageKey }),
      ...(moved && { sort: await nextProductSort(db, tenantId, input.categoryId) }),
    })
    .where(and(eq(products.tenantId, tenantId), eq(products.id, input.id)));
  return { id: input.id, oldImageKey: imageKey !== undefined ? existing.imageKey : null };
}

/** Past orders keep their own snapshot, so deleting a product never changes history. Returns its photo key. */
export async function deleteProduct(db: Db, tenantId: string, id: string): Promise<string | null> {
  const existing = await getProduct(db, tenantId, id);
  if (!existing) throw notFound('Product');
  await db.batch([
    db
      .delete(productOptionGroups)
      .where(and(eq(productOptionGroups.tenantId, tenantId), eq(productOptionGroups.productId, id))),
    db.delete(productStock).where(and(eq(productStock.tenantId, tenantId), eq(productStock.productId, id))),
    db.delete(products).where(and(eq(products.tenantId, tenantId), eq(products.id, id))),
  ]);
  return existing.imageKey;
}

export async function moveProduct(db: Db, tenantId: string, id: string, direction: Direction) {
  const product = await getProduct(db, tenantId, id);
  if (!product) throw notFound('Product');
  const siblings = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.categoryId, product.categoryId)))
    .orderBy(asc(products.sort));
  await applyOrder(db, siblings.map((r) => r.id), id, direction, (rowId, sort) =>
    db.update(products).set({ sort }).where(and(eq(products.tenantId, tenantId), eq(products.id, rowId))),
  );
}

export async function setProductSoldOut(db: Db, tenantId: string, id: string, soldOut: boolean) {
  const res = await db
    .update(products)
    .set({ soldOut })
    .where(and(eq(products.tenantId, tenantId), eq(products.id, id)))
    .returning({ id: products.id });
  if (!res.length) throw notFound('Product');
}

// ---------- Option groups ----------

export async function saveGroup(db: Db, tenantId: string, input: OptionGroupInput): Promise<string> {
  const fields = {
    name: input.name,
    minSelect: input.minSelect,
    maxSelect: input.maxSelect,
    showImages: input.showImages,
  };
  if (!input.id) {
    const [row] = await db.insert(optionGroups).values({ tenantId, ...fields }).returning({ id: optionGroups.id });
    return row.id;
  }
  const [{ n }] = await db
    .select({ n: count() })
    .from(options)
    .where(and(eq(options.tenantId, tenantId), eq(options.groupId, input.id), eq(options.isDefault, true)));
  const problem = defaultsProblem(input.maxSelect, n);
  if (problem) throw new MenuError(`${problem} Untick some pre-selected options first.`, 'conflict');
  const res = await db
    .update(optionGroups)
    .set(fields)
    .where(and(eq(optionGroups.tenantId, tenantId), eq(optionGroups.id, input.id)))
    .returning({ id: optionGroups.id });
  if (!res.length) throw notFound('Option group');
  return input.id;
}

/** Removes the group from every product, with its options. Returns the options' photo keys. */
export async function deleteGroup(db: Db, tenantId: string, id: string): Promise<string[]> {
  const group = await getGroup(db, tenantId, id);
  if (!group) throw notFound('Option group');
  const optionIds = group.options.map((o) => o.id);
  await db.batch([
    db
      .delete(productOptionGroups)
      .where(and(eq(productOptionGroups.tenantId, tenantId), eq(productOptionGroups.groupId, id))),
    db
      .delete(optionStock)
      .where(and(eq(optionStock.tenantId, tenantId), inArray(optionStock.optionId, optionIds.length ? optionIds : ['']))),
    db.delete(options).where(and(eq(options.tenantId, tenantId), eq(options.groupId, id))),
    db.delete(optionGroups).where(and(eq(optionGroups.tenantId, tenantId), eq(optionGroups.id, id))),
  ]);
  return group.options.map((o) => o.imageKey).filter((k): k is string => !!k);
}

// ---------- Options ----------

async function getOption(db: Db, tenantId: string, id: string) {
  const [row] = await db
    .select()
    .from(options)
    .where(and(eq(options.tenantId, tenantId), eq(options.id, id)));
  return row ?? null;
}

/**
 * Create or update an option (see `saveProduct` for `imageKey`). In a single-choice group, making an option
 * the default un-defaults the others, like a radio button; in a multi-choice group the count is checked.
 */
export async function saveOption(
  db: Db,
  tenantId: string,
  input: Omit<OptionInput, 'image' | 'removeImage'>,
  imageKey: string | null | undefined,
): Promise<{ id: string; oldImageKey: string | null }> {
  const [group] = await db
    .select()
    .from(optionGroups)
    .where(and(eq(optionGroups.tenantId, tenantId), eq(optionGroups.id, input.groupId)));
  if (!group) throw notFound('Option group');

  const existing = input.id ? await getOption(db, tenantId, input.id) : null;
  if (input.id && (!existing || existing.groupId !== group.id)) throw notFound('Option');

  const clearOtherDefaults = input.isDefault && group.maxSelect === 1;
  if (input.isDefault && !clearOtherDefaults) {
    const others = and(
      eq(options.tenantId, tenantId),
      eq(options.groupId, group.id),
      eq(options.isDefault, true),
      ...(existing ? [ne(options.id, existing.id)] : []),
    );
    const [{ n }] = await db.select({ n: count() }).from(options).where(others);
    const problem = defaultsProblem(group.maxSelect, n + 1);
    if (problem) throw new MenuError(problem, 'conflict');
  }

  const fields = { name: input.name, pricePence: input.price, isDefault: input.isDefault, soldOut: input.soldOut };
  const unsetDefaults = db
    .update(options)
    .set({ isDefault: false })
    .where(and(eq(options.tenantId, tenantId), eq(options.groupId, group.id)));

  if (!existing) {
    const [{ top }] = await db
      .select({ top: max(options.sort) })
      .from(options)
      .where(and(eq(options.tenantId, tenantId), eq(options.groupId, group.id)));
    const insert = db
      .insert(options)
      .values({ tenantId, groupId: group.id, ...fields, imageKey: imageKey ?? null, sort: (top ?? -1) + 1 })
      .returning({ id: options.id });
    const results = clearOtherDefaults ? await db.batch([unsetDefaults, insert]) : [await insert];
    const [row] = results[results.length - 1] as { id: string }[];
    return { id: row.id, oldImageKey: null };
  }

  const update = db
    .update(options)
    .set({ ...fields, ...(imageKey !== undefined && { imageKey }) })
    .where(and(eq(options.tenantId, tenantId), eq(options.id, existing.id)));
  if (clearOtherDefaults) await db.batch([unsetDefaults, update]);
  else await update;
  return { id: existing.id, oldImageKey: imageKey !== undefined ? existing.imageKey : null };
}

/** Returns the option's group id (to go back to) and photo key. */
export async function deleteOption(db: Db, tenantId: string, id: string) {
  const existing = await getOption(db, tenantId, id);
  if (!existing) throw notFound('Option');
  await db.batch([
    db.delete(optionStock).where(and(eq(optionStock.tenantId, tenantId), eq(optionStock.optionId, id))),
    db.delete(options).where(and(eq(options.tenantId, tenantId), eq(options.id, id))),
  ]);
  return { groupId: existing.groupId, imageKey: existing.imageKey };
}

export async function moveOption(db: Db, tenantId: string, id: string, direction: Direction) {
  const option = await getOption(db, tenantId, id);
  if (!option) throw notFound('Option');
  const siblings = await db
    .select({ id: options.id })
    .from(options)
    .where(and(eq(options.tenantId, tenantId), eq(options.groupId, option.groupId)))
    .orderBy(asc(options.sort));
  await applyOrder(db, siblings.map((r) => r.id), id, direction, (rowId, sort) =>
    db.update(options).set({ sort }).where(and(eq(options.tenantId, tenantId), eq(options.id, rowId))),
  );
}

export async function setOptionSoldOut(db: Db, tenantId: string, id: string, soldOut: boolean) {
  const res = await db
    .update(options)
    .set({ soldOut })
    .where(and(eq(options.tenantId, tenantId), eq(options.id, id)))
    .returning({ id: options.id });
  if (!res.length) throw notFound('Option');
}

// ---------- Linking groups to products ----------

export async function linkGroup(db: Db, tenantId: string, productId: string, groupId: string) {
  const [[product], [group], linked] = await db.batch([
    db.select({ id: products.id }).from(products).where(and(eq(products.tenantId, tenantId), eq(products.id, productId))),
    db
      .select({ id: optionGroups.id })
      .from(optionGroups)
      .where(and(eq(optionGroups.tenantId, tenantId), eq(optionGroups.id, groupId))),
    db
      .select()
      .from(productOptionGroups)
      .where(and(eq(productOptionGroups.tenantId, tenantId), eq(productOptionGroups.productId, productId))),
  ]);
  if (!product) throw notFound('Product');
  if (!group) throw notFound('Option group');
  if (linked.some((l) => l.groupId === groupId)) return;
  const sort = linked.reduce((m, l) => Math.max(m, l.sort), -1) + 1;
  await db.insert(productOptionGroups).values({ tenantId, productId, groupId, sort });
}

export async function unlinkGroup(db: Db, tenantId: string, productId: string, groupId: string) {
  await db
    .delete(productOptionGroups)
    .where(
      and(
        eq(productOptionGroups.tenantId, tenantId),
        eq(productOptionGroups.productId, productId),
        eq(productOptionGroups.groupId, groupId),
      ),
    );
}

export async function moveLinkedGroup(
  db: Db,
  tenantId: string,
  productId: string,
  groupId: string,
  direction: Direction,
) {
  const ids = await productGroupIds(db, tenantId, productId);
  const scope = and(eq(productOptionGroups.tenantId, tenantId), eq(productOptionGroups.productId, productId));
  await applyOrder(db, ids, groupId, direction, (rowId, sort) =>
    db.update(productOptionGroups).set({ sort }).where(and(scope, eq(productOptionGroups.groupId, rowId))),
  );
}

// ---------- Helpers ----------

/** Rewrite every sibling's sort as its index after the move, in one batch (so gaps and ties heal too). */
async function applyOrder(
  db: Db,
  ids: string[],
  id: string,
  direction: Direction,
  update: (id: string, sort: number) => BatchItem<'sqlite'>,
) {
  if (!ids.includes(id)) throw notFound('Item');
  const next = moveItem(ids, id, direction);
  if (!next) return; // already first / last
  await db.batch(next.map((rowId, i) => update(rowId, i)) as Batch);
}

/** For the stock page: every product and option with its sold-out flag. */
export async function loadStock(db: Db, tenantId: string) {
  const [cats, prods, groups, opts] = await db.batch([
    listCategoriesQuery(db, tenantId),
    db.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.sort)),
    db.select().from(optionGroups).where(eq(optionGroups.tenantId, tenantId)).orderBy(asc(optionGroups.name)),
    db.select().from(options).where(eq(options.tenantId, tenantId)).orderBy(asc(options.sort)),
  ]);
  return {
    categories: cats.map((c) => ({ ...c, products: prods.filter((p) => p.categoryId === c.id) })),
    groups: groups
      .map((g) => ({ ...g, options: opts.filter((o) => o.groupId === g.id) }))
      .filter((g) => g.options.length > 0),
  };
}

function listCategoriesQuery(db: Db, tenantId: string) {
  return db.select().from(categories).where(eq(categories.tenantId, tenantId)).orderBy(asc(categories.sort));
}


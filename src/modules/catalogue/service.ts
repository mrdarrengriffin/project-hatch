import { and, asc, count, eq, inArray, max, type SQL } from 'drizzle-orm';
import { chunk, inChunks } from '~/server/chunks';
import type { BatchItem } from 'drizzle-orm/batch';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';
import {
  categories,
  itemModifierLists,
  itemModifierOverrides,
  items,
  menuItems,
  menus,
  menuSections,
  modifierLists,
  modifierRecipes,
  modifiers,
  soldOut,
  taxRates,
  variationRecipes,
  variations,
  type SoldOutTarget,
} from '~/db/schema';
import type { Ctx } from '~/server/context';
import { salePriceFor, type SaleCut } from './sale';
import { currentBrand } from '~/modules/tenancy/service';
import { AppError, notFound } from '~/server/errors';
import {
  defaultsProblem,
  moveItem,
  type ItemInput,
  type ModifierInput,
  type ModifierListInput,
  type OverrideInput,
  type VariationInput,
} from './inputs';

type Batch = [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];
export type Category = typeof categories.$inferSelect;
export type Item = typeof items.$inferSelect;
export type Variation = typeof variations.$inferSelect;
export type ModifierList = typeof modifierLists.$inferSelect;
export type Modifier = typeof modifiers.$inferSelect;
export type Menu = typeof menus.$inferSelect;

/** Store a new order as each row's sort. `rows` are the ordered ids; `where` scopes the update. */
async function writeOrder(ctx: Ctx, table: SQLiteTable & { sort: SQLiteColumn; id: SQLiteColumn }, ids: string[]) {
  if (!ids.length) return;
  await ctx.db.batch(ids.map((id, i) => ctx.db.update(table).set({ sort: i } as never).where(eq(table.id, id))) as unknown as Batch);
}

async function move(ctx: Ctx, table: SQLiteTable & { sort: SQLiteColumn; id: SQLiteColumn; tenantId: SQLiteColumn }, scope: SQL, id: string, direction: 'up' | 'down') {
  const rows = (await ctx.db.select({ id: table.id }).from(table).where(and(eq(table.tenantId, ctx.tenantId), scope)).orderBy(asc(table.sort))) as { id: string }[];
  const next = moveItem(rows.map((r) => r.id), id, direction);
  if (next) await writeOrder(ctx, table, next);
}

async function nextSort(ctx: Ctx, column: SQLiteColumn, table: SQLiteTable, where: SQL) {
  const [row] = await ctx.db.select({ m: max(column) }).from(table).where(where);
  return ((row?.m as number | null) ?? -1) + 1;
}

// ---------- Categories ----------

export async function listCategories(ctx: Ctx): Promise<Category[]> {
  return ctx.db.select().from(categories).where(eq(categories.tenantId, ctx.tenantId)).orderBy(asc(categories.sort));
}

export async function saveCategory(ctx: Ctx, input: { id?: string | null; name: string }): Promise<string> {
  if (input.id) {
    const res = await ctx.db.update(categories).set({ name: input.name }).where(and(eq(categories.tenantId, ctx.tenantId), eq(categories.id, input.id))).returning({ id: categories.id });
    if (!res.length) throw notFound('Category');
    return input.id;
  }
  const sort = await nextSort(ctx, categories.sort, categories, eq(categories.tenantId, ctx.tenantId));
  const [row] = await ctx.db.insert(categories).values({ tenantId: ctx.tenantId, name: input.name, sort }).returning({ id: categories.id });
  return row!.id;
}

export async function moveCategory(ctx: Ctx, id: string, direction: 'up' | 'down') {
  await move(ctx, categories, eq(categories.tenantId, ctx.tenantId), id, direction);
}

export async function deleteCategory(ctx: Ctx, id: string) {
  const [used] = await ctx.db.select({ n: count() }).from(items).where(and(eq(items.tenantId, ctx.tenantId), eq(items.categoryId, id), eq(items.archived, false)));
  if (used!.n > 0) throw new AppError('Move or archive the items in this category first.', 'conflict');
  const [archived] = await ctx.db.select({ n: count() }).from(items).where(and(eq(items.tenantId, ctx.tenantId), eq(items.categoryId, id)));
  if (archived!.n > 0) throw new AppError('Archived items still belong to this category, so it stays for their history.', 'conflict');
  const res = await ctx.db.delete(categories).where(and(eq(categories.tenantId, ctx.tenantId), eq(categories.id, id))).returning({ id: categories.id });
  if (!res.length) throw notFound('Category');
}

// ---------- Items and variations ----------

export interface ItemSummary extends Item {
  variations: Variation[];
}

export async function listItems(ctx: Ctx): Promise<ItemSummary[]> {
  const [rows, vars] = await ctx.db.batch([
    ctx.db.select().from(items).where(and(eq(items.tenantId, ctx.tenantId), eq(items.archived, false))).orderBy(asc(items.sort), asc(items.name)),
    ctx.db.select().from(variations).where(and(eq(variations.tenantId, ctx.tenantId), eq(variations.archived, false))).orderBy(asc(variations.sort)),
  ]);
  return rows.map((i) => ({ ...i, variations: vars.filter((v) => v.itemId === i.id) }));
}

export async function getItem(ctx: Ctx, id: string): Promise<ItemSummary | null> {
  const [[item], vars] = await ctx.db.batch([
    ctx.db.select().from(items).where(and(eq(items.tenantId, ctx.tenantId), eq(items.id, id), eq(items.archived, false))),
    ctx.db.select().from(variations).where(and(eq(variations.tenantId, ctx.tenantId), eq(variations.itemId, id), eq(variations.archived, false))).orderBy(asc(variations.sort)),
  ]);
  return item ? { ...item, variations: vars } : null;
}

async function assertCategory(ctx: Ctx, id: string) {
  const row = await ctx.db.select({ id: categories.id }).from(categories).where(and(eq(categories.tenantId, ctx.tenantId), eq(categories.id, id)));
  if (!row.length) throw notFound('Category');
}

/** Create (with its first size at `price`) or update an item. Returns its id and the photo it replaced. */
export async function saveItem(ctx: Ctx, input: Omit<ItemInput, 'image' | 'removeImage'>, imageKey: string | null | undefined) {
  await assertCategory(ctx, input.categoryId);
  const fields = {
    categoryId: input.categoryId,
    name: input.name,
    description: input.description,
    allergens: input.allergens,
    tags: input.tags,
    badge: input.badge,
    saleEndsAt: input.saleEnds,
    quickAdd: input.quickAdd,
    allergensChecked: input.allergensChecked,
    // A new photo (or none) also drops the original kept behind an enhanced one.
    ...(imageKey !== undefined && { imageKey, originalImageKey: null }),
  };
  if (input.id) {
    const old = await getItem(ctx, input.id);
    if (!old) throw notFound('Item');
    await ctx.db.update(items).set(fields).where(and(eq(items.tenantId, ctx.tenantId), eq(items.id, input.id)));
    return { id: input.id, oldImageKey: old.imageKey, alsoUnused: imageKey !== undefined ? old.originalImageKey : null };
  }
  if (input.price === null) throw new AppError('Enter a price.');
  const id = crypto.randomUUID();
  const sort = await nextSort(ctx, items.sort, items, and(eq(items.tenantId, ctx.tenantId), eq(items.categoryId, input.categoryId))!);
  const standard = await ctx.db.query.taxRates.findFirst({ where: eq(taxRates.tenantId, ctx.tenantId), orderBy: asc(taxRates.sort) });
  await ctx.db.batch([
    ctx.db.insert(items).values({ id, tenantId: ctx.tenantId, sort, imageKey: imageKey ?? null, ...fields }),
    ctx.db.insert(variations).values({ tenantId: ctx.tenantId, itemId: id, name: '', pricePence: input.price, taxRateId: standard?.id ?? null }),
  ]);
  return { id, oldImageKey: null };
}

export async function moveItemInCategory(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const item = await getItem(ctx, id);
  if (!item) throw notFound('Item');
  await move(ctx, items, and(eq(items.categoryId, item.categoryId), eq(items.archived, false))!, id, direction);
}

/** Archive: off every menu, history keeps it. Returns the photos to delete. */
export async function archiveItem(ctx: Ctx, id: string): Promise<(string | null)[]> {
  const item = await getItem(ctx, id);
  if (!item) throw notFound('Item');
  const t = ctx.tenantId;
  await ctx.db.batch([
    ctx.db.update(items).set({ archived: true, imageKey: null, originalImageKey: null }).where(and(eq(items.tenantId, t), eq(items.id, id))),
    ctx.db.delete(menuItems).where(and(eq(menuItems.tenantId, t), eq(menuItems.itemId, id))),
    ctx.db.delete(itemModifierLists).where(and(eq(itemModifierLists.tenantId, t), eq(itemModifierLists.itemId, id))),
  ]);
  return [item.imageKey, item.originalImageKey];
}

/**
 * Point an item at different photos (AI menu photos: use an enhanced one, or restore the original). Only touches
 * items of this business; the caller deletes whatever is no longer used.
 */
export async function setItemPhotos(ctx: Ctx, id: string, photos: { imageKey: string | null; originalImageKey: string | null }) {
  const res = await ctx.db
    .update(items)
    .set(photos)
    .where(and(eq(items.tenantId, ctx.tenantId), eq(items.id, id), eq(items.archived, false)))
    .returning({ id: items.id });
  if (!res.length) throw notFound('Item');
}

export async function saveVariation(ctx: Ctx, input: VariationInput): Promise<string> {
  const item = await getItem(ctx, input.itemId);
  if (!item) throw notFound('Item');
  if (input.taxRateId) {
    const rate = await ctx.db.select({ id: taxRates.id }).from(taxRates).where(and(eq(taxRates.tenantId, ctx.tenantId), eq(taxRates.id, input.taxRateId)));
    if (!rate.length) throw notFound('VAT rate');
  }
  const others = item.variations.filter((v) => v.id !== input.id);
  if (others.length > 0 && !input.name) throw new AppError('Name each size when an item has more than one (e.g. Regular, Large).');
  const fields = { name: input.name, pricePence: input.price, salePricePence: input.salePrice, costPence: input.cost, taxRateId: input.taxRateId ?? null, sku: input.sku || null, icon: input.icon };
  if (input.id) {
    if (!item.variations.some((v) => v.id === input.id)) throw notFound('Size');
    await ctx.db.update(variations).set(fields).where(and(eq(variations.tenantId, ctx.tenantId), eq(variations.id, input.id)));
    return input.id;
  }
  if (item.variations.length === 1 && !item.variations[0]!.name) {
    throw new AppError('Give the existing size a name first (e.g. Regular), then add another.');
  }
  const [row] = await ctx.db
    .insert(variations)
    .values({ tenantId: ctx.tenantId, itemId: item.id, sort: item.variations.length, ...fields })
    .returning({ id: variations.id });
  return row!.id;
}

export async function moveVariation(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const [v] = await ctx.db.select().from(variations).where(and(eq(variations.tenantId, ctx.tenantId), eq(variations.id, id)));
  if (!v) throw notFound('Size');
  await move(ctx, variations, and(eq(variations.itemId, v.itemId), eq(variations.archived, false))!, id, direction);
}

export async function archiveVariation(ctx: Ctx, id: string) {
  const [v] = await ctx.db.select().from(variations).where(and(eq(variations.tenantId, ctx.tenantId), eq(variations.id, id)));
  if (!v) throw notFound('Size');
  const item = await getItem(ctx, v.itemId);
  if ((item?.variations.length ?? 0) <= 1) throw new AppError('An item needs at least one size. Archive the item instead.', 'conflict');
  await ctx.db.batch([
    ctx.db.update(variations).set({ archived: true }).where(eq(variations.id, id)),
    ctx.db.delete(variationRecipes).where(and(eq(variationRecipes.tenantId, ctx.tenantId), eq(variationRecipes.variationId, id))),
  ]);
}

export async function listTaxRates(ctx: Ctx) {
  return ctx.db.select().from(taxRates).where(eq(taxRates.tenantId, ctx.tenantId)).orderBy(asc(taxRates.sort));
}

// ---------- Modifier lists and modifiers ----------

export interface ListSummary extends ModifierList {
  modifiers: Modifier[];
  itemCount: number;
}

export async function listModifierLists(ctx: Ctx): Promise<ListSummary[]> {
  const [lists, mods, links] = await ctx.db.batch([
    ctx.db.select().from(modifierLists).where(eq(modifierLists.tenantId, ctx.tenantId)).orderBy(asc(modifierLists.name)),
    ctx.db.select().from(modifiers).where(and(eq(modifiers.tenantId, ctx.tenantId), eq(modifiers.archived, false))).orderBy(asc(modifiers.sort)),
    ctx.db.select().from(itemModifierLists).where(eq(itemModifierLists.tenantId, ctx.tenantId)),
  ]);
  return lists.map((l) => ({ ...l, modifiers: mods.filter((m) => m.listId === l.id), itemCount: links.filter((x) => x.listId === l.id).length }));
}

export async function getModifierList(ctx: Ctx, id: string): Promise<ListSummary | null> {
  return (await listModifierLists(ctx)).find((l) => l.id === id) ?? null;
}

export async function saveModifierList(ctx: Ctx, input: ModifierListInput): Promise<string> {
  const fields = { name: input.name, description: input.description, minSelect: input.minSelect, maxSelect: input.maxSelect, display: input.display };
  if (input.id) {
    const list = await getModifierList(ctx, input.id);
    if (!list) throw notFound('Extras');
    const problem = defaultsProblem(input.maxSelect, list.modifiers.filter((m) => m.isDefault).length);
    if (problem) throw new AppError(problem);
    await ctx.db.update(modifierLists).set(fields).where(and(eq(modifierLists.tenantId, ctx.tenantId), eq(modifierLists.id, input.id)));
    return input.id;
  }
  const [row] = await ctx.db.insert(modifierLists).values({ tenantId: ctx.tenantId, ...fields }).returning({ id: modifierLists.id });
  return row!.id;
}

/** Delete a list: unlinked from items, its modifiers archived (history keeps their names). Returns photos to delete. */
export async function deleteModifierList(ctx: Ctx, id: string): Promise<string[]> {
  const list = await getModifierList(ctx, id);
  if (!list) throw notFound('Extras');
  const t = ctx.tenantId;
  const ids = list.modifiers.map((m) => m.id);
  await ctx.db.batch([
    ctx.db.delete(itemModifierLists).where(and(eq(itemModifierLists.tenantId, t), eq(itemModifierLists.listId, id))),
    ctx.db.update(modifiers).set({ archived: true, imageKey: null }).where(and(eq(modifiers.tenantId, t), eq(modifiers.listId, id))),
    // In parts: a long list's extras would pass D1's limit of values in one statement (#48, A2).
    ...chunk(ids).flatMap((part) => [
      ctx.db.delete(modifierRecipes).where(and(eq(modifierRecipes.tenantId, t), inArray(modifierRecipes.modifierId, part))),
      ctx.db.delete(itemModifierOverrides).where(and(eq(itemModifierOverrides.tenantId, t), inArray(itemModifierOverrides.modifierId, part))),
    ]),
  ]);
  return list.modifiers.flatMap((m) => (m.imageKey ? [m.imageKey] : []));
}

export async function saveModifier(ctx: Ctx, input: Omit<ModifierInput, 'image' | 'removeImage'>, imageKey: string | null | undefined) {
  const list = await getModifierList(ctx, input.listId);
  if (!list) throw notFound('Extras');
  const others = list.modifiers.filter((m) => m.id !== input.id);
  if (input.isDefault) {
    const problem = defaultsProblem(list.maxSelect, others.filter((m) => m.isDefault).length + 1);
    if (problem) throw new AppError(problem);
  }
  const fields = {
    name: input.name,
    shortDescription: input.shortDescription,
    pricePence: input.price,
    costPence: input.cost,
    allergens: input.allergens,
    diet: input.diet,
    isDefault: input.isDefault,
    icon: input.icon,
    ...(imageKey !== undefined && { imageKey }),
  };
  if (input.id) {
    const old = list.modifiers.find((m) => m.id === input.id);
    if (!old) throw notFound('Extra');
    await ctx.db.update(modifiers).set(fields).where(and(eq(modifiers.tenantId, ctx.tenantId), eq(modifiers.id, input.id)));
    return { id: input.id, oldImageKey: old.imageKey };
  }
  const [row] = await ctx.db
    .insert(modifiers)
    .values({ tenantId: ctx.tenantId, listId: list.id, sort: list.modifiers.length, imageKey: imageKey ?? null, ...fields })
    .returning({ id: modifiers.id });
  return { id: row!.id, oldImageKey: null };
}

export async function moveModifier(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const [m] = await ctx.db.select().from(modifiers).where(and(eq(modifiers.tenantId, ctx.tenantId), eq(modifiers.id, id)));
  if (!m) throw notFound('Extra');
  await move(ctx, modifiers, and(eq(modifiers.listId, m.listId), eq(modifiers.archived, false))!, id, direction);
}

export async function archiveModifier(ctx: Ctx, id: string): Promise<string | null> {
  const [m] = await ctx.db.select().from(modifiers).where(and(eq(modifiers.tenantId, ctx.tenantId), eq(modifiers.id, id)));
  if (!m) throw notFound('Extra');
  const t = ctx.tenantId;
  await ctx.db.batch([
    ctx.db.update(modifiers).set({ archived: true, imageKey: null }).where(eq(modifiers.id, id)),
    ctx.db.delete(modifierRecipes).where(and(eq(modifierRecipes.tenantId, t), eq(modifierRecipes.modifierId, id))),
    ctx.db.delete(itemModifierOverrides).where(and(eq(itemModifierOverrides.tenantId, t), eq(itemModifierOverrides.modifierId, id))),
  ]);
  return m.imageKey;
}

// ---------- Lists on an item, and per-item overrides ----------

export async function itemLists(ctx: Ctx, itemId: string) {
  return ctx.db.select().from(itemModifierLists).where(and(eq(itemModifierLists.tenantId, ctx.tenantId), eq(itemModifierLists.itemId, itemId))).orderBy(asc(itemModifierLists.sort));
}

export async function itemOverrides(ctx: Ctx, itemId: string) {
  return ctx.db.select().from(itemModifierOverrides).where(and(eq(itemModifierOverrides.tenantId, ctx.tenantId), eq(itemModifierOverrides.itemId, itemId)));
}

export async function linkList(ctx: Ctx, itemId: string, listId: string) {
  if (!(await getItem(ctx, itemId))) throw notFound('Item');
  if (!(await getModifierList(ctx, listId))) throw notFound('Extras');
  const sort = (await itemLists(ctx, itemId)).length;
  await ctx.db.insert(itemModifierLists).values({ tenantId: ctx.tenantId, itemId, listId, sort }).onConflictDoNothing();
}

export async function unlinkList(ctx: Ctx, itemId: string, listId: string) {
  await ctx.db.delete(itemModifierLists).where(and(eq(itemModifierLists.tenantId, ctx.tenantId), eq(itemModifierLists.itemId, itemId), eq(itemModifierLists.listId, listId)));
}

export async function moveLinkedList(ctx: Ctx, itemId: string, listId: string, direction: 'up' | 'down') {
  const rows = await itemLists(ctx, itemId);
  const next = moveItem(rows.map((r) => r.listId), listId, direction);
  if (!next) return;
  await ctx.db.batch(
    next.map((id, i) =>
      ctx.db.update(itemModifierLists).set({ sort: i }).where(and(eq(itemModifierLists.tenantId, ctx.tenantId), eq(itemModifierLists.itemId, itemId), eq(itemModifierLists.listId, id))),
    ) as unknown as Batch,
  );
}

export async function setListRules(ctx: Ctx, itemId: string, listId: string, minSelect: number | null, maxSelect: number | null) {
  if (minSelect !== null && maxSelect !== null && minSelect > maxSelect) throw new AppError('The minimum can’t be more than the maximum.');
  const res = await ctx.db
    .update(itemModifierLists)
    .set({ minSelect, maxSelect })
    .where(and(eq(itemModifierLists.tenantId, ctx.tenantId), eq(itemModifierLists.itemId, itemId), eq(itemModifierLists.listId, listId)))
    .returning({ itemId: itemModifierLists.itemId });
  if (!res.length) throw notFound('Extras on this item');
}

/** Set (or clear, when nothing differs from the list) one modifier's override on one item. */
export async function setOverride(ctx: Ctx, input: OverrideInput) {
  if (!(await getItem(ctx, input.itemId))) throw notFound('Item');
  const [m] = await ctx.db.select({ id: modifiers.id }).from(modifiers).where(and(eq(modifiers.tenantId, ctx.tenantId), eq(modifiers.id, input.modifierId)));
  if (!m) throw notFound('Extra');
  const isDefault = input.isDefault === 'inherit' ? null : input.isDefault === 'yes';
  const key = and(eq(itemModifierOverrides.tenantId, ctx.tenantId), eq(itemModifierOverrides.itemId, input.itemId), eq(itemModifierOverrides.modifierId, input.modifierId));
  if (input.price === null && isDefault === null && !input.hidden) {
    await ctx.db.delete(itemModifierOverrides).where(key);
    return;
  }
  const values = { pricePence: input.price, isDefault, hidden: input.hidden };
  await ctx.db
    .insert(itemModifierOverrides)
    .values({ tenantId: ctx.tenantId, itemId: input.itemId, modifierId: input.modifierId, ...values })
    .onConflictDoUpdate({ target: [itemModifierOverrides.itemId, itemModifierOverrides.modifierId], set: values });
}

// ---------- Menus ----------

export interface MenuDetail extends Menu {
  sections: { id: string; name: string; sort: number; itemIds: string[] }[];
}

export async function listMenus(ctx: Ctx, brandId?: string): Promise<Menu[]> {
  const where = brandId ? and(eq(menus.tenantId, ctx.tenantId), eq(menus.brandId, brandId)) : eq(menus.tenantId, ctx.tenantId);
  return ctx.db.select().from(menus).where(where).orderBy(asc(menus.name));
}

export async function getMenu(ctx: Ctx, id: string): Promise<MenuDetail | null> {
  const [[menu], sections, entries] = await ctx.db.batch([
    ctx.db.select().from(menus).where(and(eq(menus.tenantId, ctx.tenantId), eq(menus.id, id))),
    ctx.db.select().from(menuSections).where(and(eq(menuSections.tenantId, ctx.tenantId), eq(menuSections.menuId, id))).orderBy(asc(menuSections.sort)),
    ctx.db.select({ sectionId: menuItems.sectionId, itemId: menuItems.itemId }).from(menuItems).innerJoin(menuSections, eq(menuSections.id, menuItems.sectionId)).where(and(eq(menuItems.tenantId, ctx.tenantId), eq(menuSections.menuId, id))).orderBy(asc(menuItems.sort)),
  ]);
  if (!menu) return null;
  return { ...menu, sections: sections.map((s) => ({ id: s.id, name: s.name, sort: s.sort, itemIds: entries.filter((e) => e.sectionId === s.id).map((e) => e.itemId) })) };
}

/** Create or rename a menu. Making one the default un-defaults the brand's others. */
export async function saveMenu(ctx: Ctx, input: { id?: string | null; brandId: string; name: string; isDefault: boolean }): Promise<string> {
  const t = ctx.tenantId;
  const existing = await listMenus(ctx, input.brandId);
  const isDefault = input.isDefault || existing.filter((m) => m.id !== input.id).every((m) => !m.isDefault);
  const id = input.id ?? crypto.randomUUID();
  if (input.id && !existing.some((m) => m.id === input.id)) throw notFound('Menu');
  const writes: BatchItem<'sqlite'>[] = [];
  if (isDefault) writes.push(ctx.db.update(menus).set({ isDefault: false }).where(and(eq(menus.tenantId, t), eq(menus.brandId, input.brandId))));
  writes.push(
    input.id
      ? ctx.db.update(menus).set({ name: input.name, isDefault }).where(and(eq(menus.tenantId, t), eq(menus.id, id)))
      : ctx.db.insert(menus).values({ id, tenantId: t, brandId: input.brandId, name: input.name, isDefault }),
  );
  await ctx.db.batch(writes as Batch);
  return id;
}

async function requireMenu(ctx: Ctx, id: string): Promise<MenuDetail> {
  const menu = await getMenu(ctx, id);
  if (!menu) throw notFound('Menu');
  return menu;
}

async function sectionOf(ctx: Ctx, sectionId: string) {
  const [s] = await ctx.db.select().from(menuSections).where(and(eq(menuSections.tenantId, ctx.tenantId), eq(menuSections.id, sectionId)));
  if (!s) throw notFound('Section');
  return s;
}

export async function saveSection(ctx: Ctx, input: { id?: string | null; menuId: string; name: string }): Promise<string> {
  const menu = await requireMenu(ctx, input.menuId);
  if (input.id) {
    if (!menu.sections.some((s) => s.id === input.id)) throw notFound('Section');
    await ctx.db.update(menuSections).set({ name: input.name }).where(eq(menuSections.id, input.id));
    return input.id;
  }
  const [row] = await ctx.db.insert(menuSections).values({ tenantId: ctx.tenantId, menuId: menu.id, name: input.name, sort: menu.sections.length }).returning({ id: menuSections.id });
  return row!.id;
}

export async function moveSection(ctx: Ctx, id: string, direction: 'up' | 'down') {
  const s = await sectionOf(ctx, id);
  await move(ctx, menuSections, eq(menuSections.menuId, s.menuId), id, direction);
}

export async function deleteSection(ctx: Ctx, id: string) {
  await sectionOf(ctx, id);
  await ctx.db.batch([
    ctx.db.delete(menuItems).where(and(eq(menuItems.tenantId, ctx.tenantId), eq(menuItems.sectionId, id))),
    ctx.db.delete(menuSections).where(eq(menuSections.id, id)),
  ]);
}

export async function addMenuItem(ctx: Ctx, sectionId: string, itemId: string) {
  await sectionOf(ctx, sectionId);
  if (!(await getItem(ctx, itemId))) throw notFound('Item');
  const [row] = await ctx.db.select({ n: count() }).from(menuItems).where(eq(menuItems.sectionId, sectionId));
  await ctx.db.insert(menuItems).values({ tenantId: ctx.tenantId, sectionId, itemId, sort: row!.n }).onConflictDoNothing();
}

export async function removeMenuItem(ctx: Ctx, sectionId: string, itemId: string) {
  await ctx.db.delete(menuItems).where(and(eq(menuItems.tenantId, ctx.tenantId), eq(menuItems.sectionId, sectionId), eq(menuItems.itemId, itemId)));
}

export async function moveMenuItem(ctx: Ctx, sectionId: string, itemId: string, direction: 'up' | 'down') {
  await sectionOf(ctx, sectionId);
  const rows = await ctx.db.select({ itemId: menuItems.itemId }).from(menuItems).where(eq(menuItems.sectionId, sectionId)).orderBy(asc(menuItems.sort));
  const next = moveItem(rows.map((r) => r.itemId), itemId, direction);
  if (!next) return;
  await ctx.db.batch(next.map((id, i) => ctx.db.update(menuItems).set({ sort: i }).where(and(eq(menuItems.sectionId, sectionId), eq(menuItems.itemId, id)))) as unknown as Batch);
}

// ---------- Sold out (per brand) ----------

export async function listSoldOut(ctx: Ctx, brandId: string) {
  return ctx.db.select().from(soldOut).where(and(eq(soldOut.tenantId, ctx.tenantId), eq(soldOut.brandId, brandId)));
}

export async function setSoldOut(ctx: Ctx, brandId: string, target: SoldOutTarget, targetId: string, isSoldOut: boolean) {
  const key = and(eq(soldOut.tenantId, ctx.tenantId), eq(soldOut.brandId, brandId), eq(soldOut.target, target), eq(soldOut.targetId, targetId));
  if (!isSoldOut) {
    await ctx.db.delete(soldOut).where(key);
    return;
  }
  await ctx.db
    .insert(soldOut)
    .values({ tenantId: ctx.tenantId, brandId, target, targetId, setBy: ctx.user?.id ?? null, setAt: new Date() })
    .onConflictDoNothing();
}

/** Session close: clear the brand's switches (when the stock setting says so). */
export async function clearSoldOut(ctx: Ctx, brandId: string) {
  await ctx.db.delete(soldOut).where(and(eq(soldOut.tenantId, ctx.tenantId), eq(soldOut.brandId, brandId)));
}

// ---------- Several items at once (#37) ----------

/** The items marked sold out (one brand per business, D35; the table keeps the brand for later). */
export async function soldOutItemIds(ctx: Ctx): Promise<Set<string>> {
  const rows = await ctx.db
    .select({ itemId: soldOut.targetId })
    .from(soldOut)
    .where(and(eq(soldOut.tenantId, ctx.tenantId), eq(soldOut.target, 'item')));
  return new Set(rows.map((r) => r.itemId));
}

async function assertItems(ctx: Ctx, ids: string[]) {
  // The bulk actions can tick a whole menu: in parts, under D1's limit of values in one statement (#48, A2).
  const rows = await inChunks(ids, (part) =>
    ctx.db
      .select({ id: items.id, name: items.name, categoryId: items.categoryId, sort: items.sort })
      .from(items)
      .where(and(eq(items.tenantId, ctx.tenantId), inArray(items.id, part), eq(items.archived, false))),
  );
  if (rows.length !== new Set(ids).size) throw notFound('Item');
  return rows;
}

/** Sold out, or back on (the business's brand, D35). */
export async function setItemsSoldOut(ctx: Ctx, ids: string[], isSoldOut: boolean) {
  await assertItems(ctx, ids);
  const brand = await currentBrand(ctx);
  for (const id of ids) await setSoldOut(ctx, brand.id, 'item', id, isSoldOut);
}

/** How much of a time slot each dish takes (#58). Only the ones that changed are written. */
export async function savePortions(ctx: Ctx, wanted: ReadonlyMap<string, number>) {
  const now = new Map((await ctx.db.select({ id: items.id, portions: items.portions }).from(items).where(and(eq(items.tenantId, ctx.tenantId), eq(items.archived, false)))).map((i) => [i.id, i.portions]));
  const changed = new Map<number, string[]>();
  for (const [id, portions] of wanted) {
    if (!now.has(id)) throw notFound('Item');
    if (now.get(id) !== portions) changed.set(portions, [...(changed.get(portions) ?? []), id]);
  }
  const updates = [...changed].flatMap(([portions, ids]) =>
    chunk(ids).map((part) => ctx.db.update(items).set({ portions }).where(and(eq(items.tenantId, ctx.tenantId), inArray(items.id, part)))),
  );
  if (updates.length) await ctx.db.batch(updates as unknown as Batch);
}

/** Move items to the end of another category, keeping their order. */
export async function moveItemsTo(ctx: Ctx, ids: string[], categoryId: string) {
  await assertCategory(ctx, categoryId);
  const rows = (await assertItems(ctx, ids)).filter((r) => r.categoryId !== categoryId);
  if (!rows.length) return;
  let sort = await nextSort(ctx, items.sort, items, and(eq(items.tenantId, ctx.tenantId), eq(items.categoryId, categoryId))!);
  const ordered = rows.sort((a, b) => a.sort - b.sort);
  await ctx.db.batch(ordered.map((r) => ctx.db.update(items).set({ categoryId, sort: sort++ }).where(and(eq(items.tenantId, ctx.tenantId), eq(items.id, r.id)))) as unknown as Batch);
}

/**
 * Put items on sale with one cut: each size gets its sale price, and the sale ends at `endsAt` (or never). Items the cut
 * can't make cheaper, or "a new price" on an item with sizes, are left as they were and named in `skipped`.
 */
export async function putItemsOnSale(ctx: Ctx, ids: string[], cut: SaleCut, endsAt: number | null): Promise<{ done: number; skipped: string[] }> {
  const rows = await assertItems(ctx, ids);
  const vars = await inChunks(ids, (part) => ctx.db.select().from(variations).where(and(eq(variations.tenantId, ctx.tenantId), inArray(variations.itemId, part), eq(variations.archived, false))));
  const writes: BatchItem<'sqlite'>[] = [];
  const skipped: string[] = [];
  for (const r of rows) {
    const mine = vars.filter((v) => v.itemId === r.id);
    const prices = mine.map((v) => salePriceFor(v.pricePence, cut));
    if (!mine.length || (cut.kind === 'price' && mine.length > 1) || prices.some((p) => p === null)) {
      skipped.push(r.name);
      continue;
    }
    mine.forEach((v, k) => writes.push(ctx.db.update(variations).set({ salePricePence: prices[k]! }).where(and(eq(variations.tenantId, ctx.tenantId), eq(variations.id, v.id)))));
    writes.push(ctx.db.update(items).set({ saleEndsAt: endsAt }).where(and(eq(items.tenantId, ctx.tenantId), eq(items.id, r.id))));
  }
  if (writes.length) await ctx.db.batch(writes as Batch);
  return { done: rows.length - skipped.length, skipped };
}

/** Take items off sale: usual prices again, no end date. */
export async function takeItemsOffSale(ctx: Ctx, ids: string[]) {
  await assertItems(ctx, ids);
  const t = ctx.tenantId;
  await ctx.db.batch(
    chunk(ids).flatMap((part) => [
      ctx.db.update(variations).set({ salePricePence: null }).where(and(eq(variations.tenantId, t), inArray(variations.itemId, part))),
      ctx.db.update(items).set({ saleEndsAt: null }).where(and(eq(items.tenantId, t), inArray(items.id, part))),
    ]) as unknown as Batch,
  );
}

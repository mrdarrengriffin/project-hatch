import { and, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '~/server/context';
import type { Lang } from '~/modules/kiosk/words';
import { items, menuSections, menuTranslations, modifierLists, modifiers, variations } from './schema';

export type MenuWords = Partial<Record<Lang, Record<string, string>>>;

/** Everything on the menu a customer reads, once each, grouped as the Translations page shows it. */
export async function menuTexts(ctx: Ctx): Promise<{ heading: string; texts: string[] }[]> {
  const t = ctx.tenantId;
  const [secs, its, vars, lists, mods] = await ctx.db.batch([
    ctx.db.select({ name: menuSections.name }).from(menuSections).where(eq(menuSections.tenantId, t)),
    ctx.db.select({ name: items.name, description: items.description }).from(items).where(and(eq(items.tenantId, t), eq(items.archived, false))),
    ctx.db.select({ name: variations.name }).from(variations).where(and(eq(variations.tenantId, t), eq(variations.archived, false))),
    ctx.db.select({ name: modifierLists.name, description: modifierLists.description }).from(modifierLists).where(eq(modifierLists.tenantId, t)),
    ctx.db.select({ name: modifiers.name }).from(modifiers).where(and(eq(modifiers.tenantId, t), eq(modifiers.archived, false))),
  ]);
  const seen = new Set<string>();
  const once = (texts: (string | null | undefined)[]) =>
    texts
      .map((s) => s?.trim() ?? '')
      .filter((s) => s && !seen.has(s) && seen.add(s))
      .sort((a, b) => a.localeCompare(b));
  return [
    { heading: 'Menu sections', texts: once(secs.map((s) => s.name)) },
    { heading: 'Dishes', texts: once(its.map((i) => i.name)) },
    { heading: 'Sizes', texts: once(vars.map((v) => v.name)) },
    { heading: 'Extras lists', texts: once(lists.map((l) => l.name)) },
    { heading: 'Extras', texts: once(mods.map((m) => m.name)) },
    { heading: 'Descriptions', texts: once([...its.map((i) => i.description), ...lists.map((l) => l.description)]) },
  ].filter((g) => g.texts.length);
}

/** The owner's translations in these languages: English wording → translation. */
export async function menuWords(ctx: Ctx, langs: Lang[]): Promise<MenuWords> {
  const others = langs.filter((l) => l !== 'en');
  if (!others.length) return {};
  const rows = await ctx.db
    .select()
    .from(menuTranslations)
    .where(and(eq(menuTranslations.tenantId, ctx.tenantId), inArray(menuTranslations.lang, others)));
  const out: MenuWords = {};
  for (const r of rows) (out[r.lang as Lang] ??= {})[r.source] = r.text;
  return out;
}

/** Replace the translations given: a blank one is removed (the kiosk shows the English). */
export async function saveMenuWords(ctx: Ctx, words: MenuWords) {
  const t = ctx.tenantId;
  // Only the menu's own wording can be translated, not Hatch's words ("Total", allergen names) (#47, B3).
  const onMenu = new Set((await menuTexts(ctx)).flatMap((g) => g.texts));
  const writes = Object.entries(words).flatMap(([lang, map]) =>
    Object.entries(map ?? {}).filter(([source, text]) => onMenu.has(source) || !text.trim()).map(([source, text]) => {
      const where = and(eq(menuTranslations.tenantId, t), eq(menuTranslations.lang, lang), eq(menuTranslations.source, source));
      const clean = text.trim().slice(0, 500);
      return clean
        ? ctx.db.insert(menuTranslations).values({ tenantId: t, lang, source, text: clean }).onConflictDoUpdate({ target: [menuTranslations.tenantId, menuTranslations.lang, menuTranslations.source], set: { text: clean } })
        : ctx.db.delete(menuTranslations).where(where);
    }),
  );
  // D1 batches in chunks, so a long menu doesn't hit the statement limit.
  for (let i = 0; i < writes.length; i += 50) {
    const chunk = writes.slice(i, i + 50);
    if (chunk.length) await ctx.db.batch(chunk as [typeof chunk[number], ...typeof chunk]);
  }
}

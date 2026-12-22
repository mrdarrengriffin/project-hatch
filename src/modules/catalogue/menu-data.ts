import type { MenuData, MenuIcons } from '~/client/basket';
import { DRAWINGS } from './item-icons/drawings';
import { iconParts } from './item-icons';
import { imageUrl } from '~/server/media/images';
import { DIETARY_TAGS } from './labels';
import { saleWords } from './sale';
import { dishForFilter, dishSuits, extraSuits } from './diet';
import { formatPence } from './pricing/price-basket';
import type { MenuItem } from './menu';

/**
 * What the kiosk and the phone page (#29) show of a menu, and their shared helpers. Display only: the server re-prices
 * everything at checkout.
 */

/** On sale: a sale price on any size (#19, D61). */
export const onSale = (i: MenuItem) => i.fromWasPence !== null || i.variations.some((v) => v.wasPence != null);

/** "Save £1.50 · ends 3pm" for a dish on sale, or null. */
export const saleFor = (i: MenuItem, now = Date.now()) =>
  saleWords(i.variations.map((v) => ({ pricePence: v.pricePence, wasPence: v.wasPence ?? null })), i.saleEndsAt, now, formatPence);

/** The usual price struck through beside a sale price. */
export const wasFor = (i: MenuItem) => formatPence(i.fromWasPence ?? Math.min(...i.variations.filter((v) => v.wasPence != null).map((v) => v.wasPence!)));

/** "from £8.50" (#20) when there are several sizes. */
export const hasFrom = (i: MenuItem) => i.variations.length > 1;

/** The browser's copy of the menu, by item id. `quickAdd`: the business lets simple items be added with one tap. */
export function toMenuData(items: MenuItem[], opts: { quickAdd: boolean }): MenuData {
  const now = Date.now();
  return Object.fromEntries(
    items.map((i) => {
      const extras = (l: MenuItem['lists'][number]) => l.modifiers.map((m) => ({ ...m, suits: extraSuits(m.diet ?? 'unset', m.allergens) }));
      const forFilter = dishForFilter({ allergens: i.allergens, suits: dishSuits(i.tags, i.allergens) }, i.lists.map((l) => ({ minSelect: l.minSelect, modifiers: extras(l) })));
      return [
      i.id,
      {
        id: i.id,
        name: i.name,
        description: i.description,
        allergens: i.allergens,
        suits: forFilter.suits,
        filterAllergens: forFilter.allergens,
        checked: i.allergensChecked,
        tags: i.tags.map((t) => DIETARY_TAGS[t]),
        // Only when there is nothing to choose (fries, drinks, sauces): optional extras would be skipped otherwise.
        quickAdd: i.quickAdd && opts.quickAdd && i.variations.length === 1 && i.lists.length === 0,
        soldOut: i.soldOut,
        imageUrl: imageUrl(i.imageKey),
        variations: i.variations.map((v) => ({ id: v.id, name: v.name, pricePence: v.pricePence, wasPence: v.wasPence ?? null, soldOut: v.soldOut, icon: iconParts(v.icon) ? v.icon : null })),
        sale: saleFor(i, now),
        saleEndsAt: onSale(i) ? i.saleEndsAt : null,
        lists: i.lists.map((l) => ({
          id: l.id,
          name: l.name,
          description: l.description ?? '',
          minSelect: l.minSelect,
          maxSelect: l.maxSelect,
          display: l.display ?? 'chips',
          modifiers: l.modifiers.map((m) => ({
            id: m.id,
            name: m.name,
            pricePence: m.pricePence,
            soldOut: m.soldOut,
            isDefault: m.isDefault,
            allergens: m.allergens,
            suits: extraSuits(m.diet ?? 'unset', m.allergens),
            imageUrl: l.display === 'images' ? imageUrl(m.imageKey) : null,
            icon: iconParts(m.icon) ? m.icon : null,
          })),
        })),
      },
    ];
    }),
  );
}

/** The drawings `menu` uses (#34), so the page sends only those. */
export function menuIcons(menu: MenuData): MenuIcons {
  const used = new Set<string>();
  for (const item of Object.values(menu)) {
    for (const v of item.variations) if (v.icon) used.add(iconParts(v.icon)!.id);
    for (const l of item.lists) for (const m of l.modifiers) if (m.icon) used.add(iconParts(m.icon)!.id);
  }
  return Object.fromEntries([...used].map((id) => [id, DRAWINGS[id]!]));
}

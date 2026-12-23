import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { env } from 'cloudflare:workers';

import { can, guarded, kitchen, type Access } from '~/server/actions';
import type { Ctx } from '~/server/context';
import { deleteImages, replacedImage, storeImage } from '~/server/media/images';
import { notifyTruck } from '~/modules/live/notify';
import { getBrand } from '~/modules/tenancy/service';
import * as cat from './service';
import type { SaleCut } from './sale';
import { saveMenuWords, type MenuWords } from './translations';
import type { Lang } from '~/modules/kiosk/words';
import { hasFeature } from '~/modules/features/service';
import { AppError } from '~/server/errors';
import {
  bulkItemsInput,
  categoryInput,
  itemSoldOutInput,
  parsePricePence,
  portionsFromForm,
  idInput,
  itemInput,
  itemListInput,
  itemListMoveInput,
  itemListRulesInput,
  menuInput,
  menuItemInput,
  menuItemMoveInput,
  modifierInput,
  modifierListInput,
  moveInput,
  overrideInput,
  sectionInput,
  soldOutInput,
  variationInput,
} from './inputs';

/** A guarded catalogue write; once it has succeeded, tell every screen (kiosks, KDS, admin) to refresh. */
export function menuWrite<I, O>(roles: Access, fn: (input: I, ctx: Ctx) => Promise<O>) {
  return guarded<I, O>(roles, async (input, ctx) => {
    const result = await fn(input, ctx);
    await notifyTruck(ctx.tenantId, { type: 'menu.changed' });
    return result;
  });
}

/**
 * Store a newly uploaded photo, run the save, then delete whichever photo is no longer used.
 * `remove` without an upload clears the photo. On failure the new upload is removed again.
 */
async function withPhoto(
  tenantId: string,
  upload: File | null,
  remove: boolean,
  save: (imageKey: string | null | undefined) => Promise<{ id: string; oldImageKey: string | null; alsoUnused?: string | null }>,
) {
  const imageKey = upload ? await storeImage(env.MEDIA, tenantId, upload) : remove ? null : undefined;
  try {
    const { id, oldImageKey, alsoUnused } = await save(imageKey);
    await deleteImages(env.MEDIA, [replacedImage(oldImageKey, imageKey), alsoUnused]);
    return { id };
  } catch (e) {
    if (imageKey) await deleteImages(env.MEDIA, [imageKey]);
    throw e;
  }
}

const O = can('menu');

/** Owner-only catalogue editing. Every write is scoped to the signed-in tenant inside the service. */
/** The Translations page's form: `s:N` is an English text, `t:<lang>:N` its translation. */
function wordsFromForm(form: FormData): MenuWords {
  const words: MenuWords = {};
  for (const [key, value] of form) {
    const m = /^t:(pl|es|fr):(\d+)$/.exec(key);
    const source = m && form.get(`s:${m[2]}`);
    if (!m || typeof source !== 'string' || typeof value !== 'string') continue;
    (words[m[1] as Lang] ??= {})[source] = value;
  }
  return words;
}

export const catalogueActions = {
  saveTranslations: defineAction({
    accept: 'form',
    input: z.instanceof(FormData),
    handler: menuWrite(O, async (form: FormData, ctx) => {
      if (!(await hasFeature(ctx, 'languages'))) throw new AppError('Languages aren’t switched on for this business.', 'forbidden');
      await saveMenuWords(ctx, wordsFromForm(form));
    }),
  }),
  saveCategory: defineAction({ accept: 'form', input: categoryInput, handler: menuWrite(O, async (input, ctx) => ({ id: await cat.saveCategory(ctx, input) })) }),
  deleteCategory: defineAction({ accept: 'form', input: idInput, handler: menuWrite(O, ({ id }, ctx) => cat.deleteCategory(ctx, id)) }),
  moveCategory: defineAction({ accept: 'form', input: moveInput, handler: menuWrite(O, ({ id, direction }, ctx) => cat.moveCategory(ctx, id, direction)) }),

  saveItem: defineAction({
    accept: 'form',
    input: itemInput,
    handler: menuWrite(O, ({ image, removeImage, ...input }, ctx) => withPhoto(ctx.tenantId, image, removeImage, (key) => cat.saveItem(ctx, input, key))),
  }),
  moveItem: defineAction({ accept: 'form', input: moveInput, handler: menuWrite(O, ({ id, direction }, ctx) => cat.moveItemInCategory(ctx, id, direction)) }),
  archiveItem: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(O, async ({ id }, ctx) => {
      await deleteImages(env.MEDIA, await cat.archiveItem(ctx, id));
    }),
  }),

  saveVariation: defineAction({ accept: 'form', input: variationInput, handler: menuWrite(O, async (input, ctx) => ({ id: await cat.saveVariation(ctx, input) })) }),
  moveVariation: defineAction({ accept: 'form', input: moveInput, handler: menuWrite(O, ({ id, direction }, ctx) => cat.moveVariation(ctx, id, direction)) }),
  archiveVariation: defineAction({ accept: 'form', input: idInput, handler: menuWrite(O, ({ id }, ctx) => cat.archiveVariation(ctx, id)) }),

  saveList: defineAction({ accept: 'form', input: modifierListInput, handler: menuWrite(O, async (input, ctx) => ({ id: await cat.saveModifierList(ctx, input) })) }),
  deleteList: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(O, async ({ id }, ctx) => {
      await deleteImages(env.MEDIA, await cat.deleteModifierList(ctx, id));
    }),
  }),
  saveModifier: defineAction({
    accept: 'form',
    input: modifierInput,
    handler: menuWrite(O, ({ image, removeImage, ...input }, ctx) => withPhoto(ctx.tenantId, image, removeImage, (key) => cat.saveModifier(ctx, input, key))),
  }),
  moveModifier: defineAction({ accept: 'form', input: moveInput, handler: menuWrite(O, ({ id, direction }, ctx) => cat.moveModifier(ctx, id, direction)) }),
  archiveModifier: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(O, async ({ id }, ctx) => {
      await deleteImages(env.MEDIA, [await cat.archiveModifier(ctx, id)]);
    }),
  }),

  linkList: defineAction({ accept: 'form', input: itemListInput, handler: menuWrite(O, ({ itemId, listId }, ctx) => cat.linkList(ctx, itemId, listId)) }),
  unlinkList: defineAction({ accept: 'form', input: itemListInput, handler: menuWrite(O, ({ itemId, listId }, ctx) => cat.unlinkList(ctx, itemId, listId)) }),
  moveLinkedList: defineAction({
    accept: 'form',
    input: itemListMoveInput,
    handler: menuWrite(O, ({ itemId, listId, direction }, ctx) => cat.moveLinkedList(ctx, itemId, listId, direction)),
  }),
  setListRules: defineAction({
    accept: 'form',
    input: itemListRulesInput,
    handler: menuWrite(O, ({ itemId, listId, minSelect, maxSelect }, ctx) => cat.setListRules(ctx, itemId, listId, minSelect, maxSelect)),
  }),
  setOverride: defineAction({ accept: 'form', input: overrideInput, handler: menuWrite(O, (input, ctx) => cat.setOverride(ctx, input)) }),

  saveMenu: defineAction({
    accept: 'form',
    input: menuInput,
    handler: menuWrite(O, async (input, ctx) => {
      await getBrand(ctx, input.brandId);
      return { id: await cat.saveMenu(ctx, input) };
    }),
  }),
  saveSection: defineAction({ accept: 'form', input: sectionInput, handler: menuWrite(O, async (input, ctx) => ({ id: await cat.saveSection(ctx, input) })) }),
  moveSection: defineAction({ accept: 'form', input: moveInput, handler: menuWrite(O, ({ id, direction }, ctx) => cat.moveSection(ctx, id, direction)) }),
  deleteSection: defineAction({ accept: 'form', input: idInput, handler: menuWrite(O, ({ id }, ctx) => cat.deleteSection(ctx, id)) }),
  addMenuItem: defineAction({ accept: 'form', input: menuItemInput, handler: menuWrite(O, ({ sectionId, itemId }, ctx) => cat.addMenuItem(ctx, sectionId, itemId)) }),
  removeMenuItem: defineAction({ accept: 'form', input: menuItemInput, handler: menuWrite(O, ({ sectionId, itemId }, ctx) => cat.removeMenuItem(ctx, sectionId, itemId)) }),
  /** Settings, Phone ordering (#58): how much of a time slot each dish takes. Fields are `p:<item id>`. */
  savePortions: defineAction({
    accept: 'form',
    input: z.instanceof(FormData),
    handler: menuWrite(O, (form: FormData, ctx) => cat.savePortions(ctx, portionsFromForm(form))),
  }),
  /** The Items list's bar (#37): act on every ticked item at once. */
  bulkItems: defineAction({
    accept: 'form',
    input: bulkItemsInput,
    handler: menuWrite(O, async (input, ctx) => {
      const ids = [...new Set(input.ids)];
      if (input.do === 'soldOut' || input.do === 'backOn') return void (await cat.setItemsSoldOut(ctx, ids, input.do === 'soldOut'));
      if (input.do === 'endSale') return void (await cat.takeItemsOffSale(ctx, ids));
      if (input.do === 'move') {
        if (!input.categoryId) throw new AppError('Choose a category.');
        return void (await cat.moveItemsTo(ctx, ids, input.categoryId));
      }
      const raw = (input.amount ?? '').trim();
      let cut: SaleCut;
      if (input.cut === 'percent') {
        const percent = Number(raw.replace('%', ''));
        if (!Number.isInteger(percent) || percent < 1 || percent > 99) throw new AppError('Enter a percentage from 1 to 99.');
        cut = { kind: 'percent', percent };
      } else {
        const pence = parsePricePence(raw);
        if (pence === null || pence <= 0) throw new AppError('Enter an amount like 1.50.');
        cut = { kind: input.cut === 'price' ? 'price' : 'off', pence };
      }
      const { done, skipped } = await cat.putItemsOnSale(ctx, ids, cut, input.saleEnds);
      if (!done) throw new AppError(`That doesn’t make ${skipped.length === 1 ? skipped[0] : 'any of them'} cheaper. Nothing was put on sale.`);
      return { skipped };
    }),
  }),
  moveMenuItem: defineAction({
    accept: 'form',
    input: menuItemMoveInput,
    handler: menuWrite(O, ({ sectionId, itemId, direction }, ctx) => cat.moveMenuItem(ctx, sectionId, itemId, direction)),
  }),
};

/** Sold-out switches: any signed-in staff member, per brand (from the KDS's stock page or the admin). */
export const soldOutActions = {
  /** An item's switch in the admin (#37): sold out at one brand, or at every brand. */
  setItemSoldOut: defineAction({
    accept: 'form',
    input: itemSoldOutInput,
    handler: menuWrite(kitchen('stock'), async ({ itemId, soldOut }, ctx) => {
      await cat.setItemsSoldOut(ctx, [itemId], soldOut === 'yes');
    }),
  }),
  setSoldOut: defineAction({
    accept: 'form',
    input: soldOutInput,
    handler: menuWrite(kitchen('stock'), async ({ brandId, target, targetId, soldOut }, ctx) => {
      await getBrand(ctx, brandId);
      await cat.setSoldOut(ctx, brandId, target, targetId, soldOut);
    }),
  }),
};

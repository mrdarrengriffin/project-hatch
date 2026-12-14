import { defineAction } from 'astro:actions';
import { env } from 'cloudflare:workers';
import type { Role } from '~/db/schema';
import { guarded, OWNER_ROLES, STAFF_ROLES } from '~/server/actions';
import type { Ctx } from '~/server/context';
import { deleteImages, storeImage } from '~/server/media/images';
import { notifyTruck } from '~/modules/live/notify';
import * as menu from './service';
import {
  categoryInput,
  idInput,
  moveInput,
  optionGroupInput,
  optionInput,
  productGroupInput,
  productGroupMoveInput,
  productInput,
  soldOutInput,
} from './inputs';

/** A guarded menu write; once it has succeeded, tell the truck's screens (kiosks, KDS, admin) to refresh. */
export function menuWrite<I, O>(roles: readonly Role[], fn: (input: I, ctx: Ctx) => Promise<O>) {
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
  save: (imageKey: string | null | undefined) => Promise<{ id: string; oldImageKey: string | null }>,
) {
  const imageKey = upload ? await storeImage(env.MEDIA, tenantId, upload) : remove ? null : undefined;
  try {
    const { id, oldImageKey } = await save(imageKey);
    if (oldImageKey && oldImageKey !== imageKey) await deleteImages(env.MEDIA, [oldImageKey]);
    return { id };
  } catch (e) {
    if (imageKey) await deleteImages(env.MEDIA, [imageKey]);
    throw e;
  }
}

/** Owner-only menu editing. Every write is scoped to the signed-in tenant inside the service. */
export const catalogueActions = {
  saveCategory: defineAction({
    accept: 'form',
    input: categoryInput,
    handler: menuWrite(OWNER_ROLES, async (input, { db, tenantId }) => ({ id: await menu.saveCategory(db, tenantId, input) })),
  }),
  deleteCategory: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(OWNER_ROLES, ({ id }, { db, tenantId }) => menu.deleteCategory(db, tenantId, id)),
  }),
  moveCategory: defineAction({
    accept: 'form',
    input: moveInput,
    handler: menuWrite(OWNER_ROLES, ({ id, direction }, { db, tenantId }) => menu.moveCategory(db, tenantId, id, direction)),
  }),

  saveProduct: defineAction({
    accept: 'form',
    input: productInput,
    handler: menuWrite(OWNER_ROLES, ({ image, removeImage, ...input }, { db, tenantId }) =>
      withPhoto(tenantId, image, removeImage, (key) => menu.saveProduct(db, tenantId, input, key)),
    ),
  }),
  deleteProduct: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(OWNER_ROLES, async ({ id }, { db, tenantId }) => {
      await deleteImages(env.MEDIA, [await menu.deleteProduct(db, tenantId, id)]);
    }),
  }),
  moveProduct: defineAction({
    accept: 'form',
    input: moveInput,
    handler: menuWrite(OWNER_ROLES, ({ id, direction }, { db, tenantId }) => menu.moveProduct(db, tenantId, id, direction)),
  }),

  saveGroup: defineAction({
    accept: 'form',
    input: optionGroupInput,
    handler: menuWrite(OWNER_ROLES, async (input, { db, tenantId }) => ({ id: await menu.saveGroup(db, tenantId, input) })),
  }),
  deleteGroup: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(OWNER_ROLES, async ({ id }, { db, tenantId }) => {
      await deleteImages(env.MEDIA, await menu.deleteGroup(db, tenantId, id));
    }),
  }),

  saveOption: defineAction({
    accept: 'form',
    input: optionInput,
    handler: menuWrite(OWNER_ROLES, ({ image, removeImage, ...input }, { db, tenantId }) =>
      withPhoto(tenantId, image, removeImage, (key) => menu.saveOption(db, tenantId, input, key)),
    ),
  }),
  deleteOption: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(OWNER_ROLES, async ({ id }, { db, tenantId }) => {
      const { imageKey } = await menu.deleteOption(db, tenantId, id);
      await deleteImages(env.MEDIA, [imageKey]);
    }),
  }),
  moveOption: defineAction({
    accept: 'form',
    input: moveInput,
    handler: menuWrite(OWNER_ROLES, ({ id, direction }, { db, tenantId }) => menu.moveOption(db, tenantId, id, direction)),
  }),

  linkGroup: defineAction({
    accept: 'form',
    input: productGroupInput,
    handler: menuWrite(OWNER_ROLES, ({ productId, groupId }, { db, tenantId }) => menu.linkGroup(db, tenantId, productId, groupId)),
  }),
  unlinkGroup: defineAction({
    accept: 'form',
    input: productGroupInput,
    handler: menuWrite(OWNER_ROLES, ({ productId, groupId }, { db, tenantId }) => menu.unlinkGroup(db, tenantId, productId, groupId)),
  }),
  moveLinkedGroup: defineAction({
    accept: 'form',
    input: productGroupMoveInput,
    handler: menuWrite(OWNER_ROLES, ({ productId, groupId, direction }, { db, tenantId }) =>
      menu.moveLinkedGroup(db, tenantId, productId, groupId, direction),
    ),
  }),
};

/** Sold-out switches: any signed-in staff member, from the KDS's stock page or the admin. */
export const soldOutActions = {
  setProductSoldOut: defineAction({
    accept: 'form',
    input: soldOutInput,
    handler: menuWrite(STAFF_ROLES, ({ id, soldOut }, { db, tenantId }) => menu.setProductSoldOut(db, tenantId, id, soldOut)),
  }),
  setOptionSoldOut: defineAction({
    accept: 'form',
    input: soldOutInput,
    handler: menuWrite(STAFF_ROLES, ({ id, soldOut }, { db, tenantId }) => menu.setOptionSoldOut(db, tenantId, id, soldOut)),
  }),
};

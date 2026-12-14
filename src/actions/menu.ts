import { defineAction } from 'astro:actions';
import { env } from 'cloudflare:workers';
import { getDb } from '../server/db';
import { deleteImages, storeImage } from '../server/media/images';
import * as menu from '../server/menu/admin';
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
} from '../server/menu/validation';
import { notifyTruck } from '../server/kds/notify';
import * as stock from '../server/stock/admin';
import { countsInput, recipeLineInput, recipeRemoveInput, stockItemInput } from '../server/stock/validation';
import { asAction, OWNER_ROLES, requireRole, STAFF_ROLES } from './require-role';

/** Run a menu write; once it has succeeded, tell the truck's screens (kiosks, KDS, admin) to refresh. */
async function asMenuWrite<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
  const result = await asAction(fn);
  await notifyTruck(tenantId, { type: 'menu.changed' });
  return result;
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

/** Owner-only menu editing. Every write is scoped to the signed-in tenant inside `server/menu/admin`. */
export const menuActions = {
  saveCategory: defineAction({
    accept: 'form',
    input: categoryInput,
    handler: async (input, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, async () => ({ id: await menu.saveCategory(getDb(), locals.tenant.id, input) }));
    },
  }),
  deleteCategory: defineAction({
    accept: 'form',
    input: idInput,
    handler: async ({ id }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.deleteCategory(getDb(), locals.tenant.id, id));
    },
  }),
  moveCategory: defineAction({
    accept: 'form',
    input: moveInput,
    handler: async ({ id, direction }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.moveCategory(getDb(), locals.tenant.id, id, direction));
    },
  }),

  saveProduct: defineAction({
    accept: 'form',
    input: productInput,
    handler: async ({ image, removeImage, ...input }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      const tenantId = locals.tenant.id;
      return asMenuWrite(locals.tenant.id, () =>
        withPhoto(tenantId, image, removeImage, (key) => menu.saveProduct(getDb(), tenantId, input, key)),
      );
    },
  }),
  deleteProduct: defineAction({
    accept: 'form',
    input: idInput,
    handler: async ({ id }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, async () => {
        const imageKey = await menu.deleteProduct(getDb(), locals.tenant.id, id);
        await deleteImages(env.MEDIA, [imageKey]);
      });
    },
  }),
  moveProduct: defineAction({
    accept: 'form',
    input: moveInput,
    handler: async ({ id, direction }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.moveProduct(getDb(), locals.tenant.id, id, direction));
    },
  }),

  saveGroup: defineAction({
    accept: 'form',
    input: optionGroupInput,
    handler: async (input, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, async () => ({ id: await menu.saveGroup(getDb(), locals.tenant.id, input) }));
    },
  }),
  deleteGroup: defineAction({
    accept: 'form',
    input: idInput,
    handler: async ({ id }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, async () => {
        const keys = await menu.deleteGroup(getDb(), locals.tenant.id, id);
        await deleteImages(env.MEDIA, keys);
      });
    },
  }),

  saveOption: defineAction({
    accept: 'form',
    input: optionInput,
    handler: async ({ image, removeImage, ...input }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      const tenantId = locals.tenant.id;
      return asMenuWrite(locals.tenant.id, () =>
        withPhoto(tenantId, image, removeImage, (key) => menu.saveOption(getDb(), tenantId, input, key)),
      );
    },
  }),
  deleteOption: defineAction({
    accept: 'form',
    input: idInput,
    handler: async ({ id }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, async () => {
        const { imageKey } = await menu.deleteOption(getDb(), locals.tenant.id, id);
        await deleteImages(env.MEDIA, [imageKey]);
      });
    },
  }),
  moveOption: defineAction({
    accept: 'form',
    input: moveInput,
    handler: async ({ id, direction }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.moveOption(getDb(), locals.tenant.id, id, direction));
    },
  }),

  linkGroup: defineAction({
    accept: 'form',
    input: productGroupInput,
    handler: async ({ productId, groupId }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.linkGroup(getDb(), locals.tenant.id, productId, groupId));
    },
  }),
  unlinkGroup: defineAction({
    accept: 'form',
    input: productGroupInput,
    handler: async ({ productId, groupId }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.unlinkGroup(getDb(), locals.tenant.id, productId, groupId));
    },
  }),
  moveLinkedGroup: defineAction({
    accept: 'form',
    input: productGroupMoveInput,
    handler: async ({ productId, groupId, direction }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.moveLinkedGroup(getDb(), locals.tenant.id, productId, groupId, direction));
    },
  }),

  saveStockItem: defineAction({
    accept: 'form',
    input: stockItemInput,
    handler: async (input, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, async () => ({ id: await stock.saveStockItem(getDb(), locals.tenant.id, input) }));
    },
  }),
  deleteStockItem: defineAction({
    accept: 'form',
    input: idInput,
    handler: async ({ id }, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => stock.deleteStockItem(getDb(), locals.tenant.id, id));
    },
  }),
  setRecipeLine: defineAction({
    accept: 'form',
    input: recipeLineInput,
    handler: async (input, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => stock.setRecipeLine(getDb(), locals.tenant.id, input));
    },
  }),
  removeRecipeLine: defineAction({
    accept: 'form',
    input: recipeRemoveInput,
    handler: async (input, { locals }) => {
      requireRole(locals.user, OWNER_ROLES);
      return asMenuWrite(locals.tenant.id, () => stock.removeRecipeLine(getDb(), locals.tenant.id, input));
    },
  }),
};

/** Sold-out switches and stock counts: any signed-in staff member, from the KDS's stock page or the admin. */
export const stockActions = {
  setProductSoldOut: defineAction({
    accept: 'form',
    input: soldOutInput,
    handler: async ({ id, soldOut }, { locals }) => {
      requireRole(locals.user, STAFF_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.setProductSoldOut(getDb(), locals.tenant.id, id, soldOut));
    },
  }),
  setCounts: defineAction({
    accept: 'form',
    input: countsInput,
    handler: async ({ ids, quantities }, { locals }) => {
      requireRole(locals.user, STAFF_ROLES);
      return asMenuWrite(locals.tenant.id, () => stock.setCounts(getDb(), locals.tenant.id, ids, quantities));
    },
  }),
  setOptionSoldOut: defineAction({
    accept: 'form',
    input: soldOutInput,
    handler: async ({ id, soldOut }, { locals }) => {
      requireRole(locals.user, STAFF_ROLES);
      return asMenuWrite(locals.tenant.id, () => menu.setOptionSoldOut(getDb(), locals.tenant.id, id, soldOut));
    },
  }),
};

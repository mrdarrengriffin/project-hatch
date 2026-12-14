import { defineAction } from 'astro:actions';
import { OWNER_ROLES, STAFF_ROLES } from '~/server/actions';
import { idInput } from '~/modules/catalogue/inputs';
import { menuWrite } from '~/modules/catalogue/actions';
import * as stock from './service';
import { countsInput, recipeLineInput, recipeRemoveInput, stockItemInput } from './inputs';

/** Owner-only: stock items and recipes. Stock changes what the kiosk can sell, so each write refreshes screens. */
export const inventoryActions = {
  saveStockItem: defineAction({
    accept: 'form',
    input: stockItemInput,
    handler: menuWrite(OWNER_ROLES, async (input, { db, tenantId }) => ({ id: await stock.saveStockItem(db, tenantId, input) })),
  }),
  deleteStockItem: defineAction({
    accept: 'form',
    input: idInput,
    handler: menuWrite(OWNER_ROLES, ({ id }, { db, tenantId }) => stock.deleteStockItem(db, tenantId, id)),
  }),
  setRecipeLine: defineAction({
    accept: 'form',
    input: recipeLineInput,
    handler: menuWrite(OWNER_ROLES, (input, { db, tenantId }) => stock.setRecipeLine(db, tenantId, input)),
  }),
  removeRecipeLine: defineAction({
    accept: 'form',
    input: recipeRemoveInput,
    handler: menuWrite(OWNER_ROLES, (input, { db, tenantId }) => stock.removeRecipeLine(db, tenantId, input)),
  }),
};

/** Stock counts: any signed-in staff member. */
export const countActions = {
  setCounts: defineAction({
    accept: 'form',
    input: countsInput,
    handler: menuWrite(STAFF_ROLES, ({ ids, quantities }, { db, tenantId }) => stock.setCounts(db, tenantId, ids, quantities)),
  }),
};

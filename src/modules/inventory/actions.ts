import { defineAction } from 'astro:actions';
import { MANAGER_ROLES, OWNER_ROLES, STAFF_ROLES } from '~/server/actions';
import { idInput } from '~/modules/catalogue/inputs';
import { menuWrite } from '~/modules/catalogue/actions';
import { getBrand } from '~/modules/tenancy/service';
import * as stock from './service';
import { countsInput, ingredientInput, movementInput, recipeLineInput, recipeRemoveInput } from './inputs';

/** Ingredients and recipes: owners (they shape the catalogue). Each write can change what's available, so screens refresh. */
export const recipeActions = {
  saveIngredient: defineAction({ accept: 'form', input: ingredientInput, handler: menuWrite(OWNER_ROLES, async (input, ctx) => ({ id: await stock.saveIngredient(ctx, input) })) }),
  archiveIngredient: defineAction({ accept: 'form', input: idInput, handler: menuWrite(OWNER_ROLES, ({ id }, ctx) => stock.archiveIngredient(ctx, id)) }),
  setRecipeLine: defineAction({ accept: 'form', input: recipeLineInput, handler: menuWrite(OWNER_ROLES, (input, ctx) => stock.setRecipeLine(ctx, input)) }),
  removeRecipeLine: defineAction({ accept: 'form', input: recipeRemoveInput, handler: menuWrite(OWNER_ROLES, (input, ctx) => stock.removeRecipeLine(ctx, input)) }),
};

/** Deliveries and waste: managers. */
export const inventoryActions = {
  recordMovement: defineAction({
    accept: 'form',
    input: movementInput,
    handler: menuWrite(MANAGER_ROLES, async (input, ctx) => {
      await getBrand(ctx, input.brandId);
      await stock.recordMovement(ctx, input);
    }),
  }),
};

/** Stock counts on a truck: any signed-in staff member. */
export const countActions = {
  setCounts: defineAction({
    accept: 'form',
    input: countsInput,
    handler: menuWrite(STAFF_ROLES, async ({ brandId, ids, quantities }, ctx) => {
      await getBrand(ctx, brandId);
      await stock.setCounts(ctx, brandId, ids, quantities);
    }),
  }),
};

import { defineAction } from 'astro:actions';
import { can, kitchen } from '~/server/actions';
import { idInput } from '~/modules/catalogue/inputs';
import { menuWrite } from '~/modules/catalogue/actions';
import { getBrand } from '~/modules/tenancy/service';
import * as stock from './service';
import { countsInput, ingredientInput, movementInput, recipeLineInput, recipeRemoveInput } from './inputs';

/** Ingredients and recipes: owners (they shape the catalogue). Each write can change what's available, so screens refresh. */
export const recipeActions = {
  saveIngredient: defineAction({ accept: 'form', input: ingredientInput, handler: menuWrite(can('menu'), async (input, ctx) => ({ id: await stock.saveIngredient(ctx, input) })) }),
  archiveIngredient: defineAction({ accept: 'form', input: idInput, handler: menuWrite(can('menu'), ({ id }, ctx) => stock.archiveIngredient(ctx, id)) }),
  setRecipeLine: defineAction({ accept: 'form', input: recipeLineInput, handler: menuWrite(can('menu'), (input, ctx) => stock.setRecipeLine(ctx, input)) }),
  removeRecipeLine: defineAction({ accept: 'form', input: recipeRemoveInput, handler: menuWrite(can('menu'), (input, ctx) => stock.removeRecipeLine(ctx, input)) }),
};

/** Deliveries and waste: managers. */
export const inventoryActions = {
  recordMovement: defineAction({
    accept: 'form',
    input: movementInput,
    handler: menuWrite(can('stock'), async (input, ctx) => {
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
    handler: menuWrite(kitchen('stock'), async ({ brandId, ids, quantities }, ctx) => {
      await getBrand(ctx, brandId);
      await stock.setCounts(ctx, brandId, ids, quantities);
    }),
  }),
};

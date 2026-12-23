import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { menuWrite } from '~/modules/catalogue/actions';
import { FRAMING_IDS, LOOK_IDS } from './photos/looks';
import { discardItemPhoto, enhanceItemPhoto, restoreItemPhoto, saveMenuLook, useItemPhoto } from './photos/service';
import { suggestTranslations } from './translate/service';

const id = z.string().min(1).max(64);
const look = z.object({ look: z.enum(LOOK_IDS), framing: z.enum(FRAMING_IDS) });
const O = can('menu');

/**
 * AI menu photos on the item page (issue #11). Enhancing and discarding change nothing on the menu; using a result or
 * restoring the original does, so those tell every screen to refresh.
 */
export const photoActions = {
  enhancePhoto: defineAction({ input: z.object({ itemId: id, just: look.optional() }), handler: guarded(O, ({ itemId, just }, ctx) => enhanceItemPhoto(ctx, itemId, just)) }),
  /** The look for the whole menu (#15). It changes nothing on the menu by itself. */
  saveLook: defineAction({ accept: 'form', input: look, handler: guarded(O, (chosen, ctx) => saveMenuLook(ctx, chosen)) }),
  discardPhoto: defineAction({ input: z.object({ id }), handler: guarded(O, ({ id }, ctx) => discardItemPhoto(ctx, id)) }),
  usePhoto: defineAction({
    accept: 'form',
    input: z.object({ id, image: z.instanceof(File), compared: z.boolean().default(false) }),
    handler: menuWrite(O, ({ id, image, compared }, ctx) => useItemPhoto(ctx, id, image, compared)),
  }),
  /** Translations page (#32): suggestions for one language's blank boxes; the owner checks them and saves. */
  suggestTranslations: defineAction({
    input: z.object({ lang: z.enum(['pl', 'es', 'fr']) }),
    handler: guarded(O, ({ lang }, ctx) => suggestTranslations(ctx, lang)),
  }),
  restorePhoto: defineAction({
    accept: 'form',
    input: z.object({ itemId: id }),
    handler: menuWrite(O, ({ itemId }, ctx) => restoreItemPhoto(ctx, itemId)),
  }),
};

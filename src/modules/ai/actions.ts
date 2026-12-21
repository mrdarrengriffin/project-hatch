import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { menuWrite } from '~/modules/catalogue/actions';
import { discardItemPhoto, enhanceItemPhoto, restoreItemPhoto, useItemPhoto } from './photos/service';
import { suggestTranslations } from './translate/service';

const id = z.string().min(1).max(64);
const O = can('menu');

/**
 * AI menu photos on the item page (issue #11). Enhancing and discarding change nothing on the menu; using a result or
 * restoring the original does, so those tell every screen to refresh.
 */
export const photoActions = {
  enhancePhoto: defineAction({ input: z.object({ itemId: id }), handler: guarded(O, ({ itemId }, ctx) => enhanceItemPhoto(ctx, itemId)) }),
  discardPhoto: defineAction({ input: z.object({ id }), handler: guarded(O, ({ id }, ctx) => discardItemPhoto(ctx, id)) }),
  usePhoto: defineAction({
    accept: 'form',
    input: z.object({ id, image: z.instanceof(File) }),
    handler: menuWrite(O, ({ id, image }, ctx) => useItemPhoto(ctx, id, image)),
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

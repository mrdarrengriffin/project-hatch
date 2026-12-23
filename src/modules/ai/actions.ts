import { waitUntil } from 'cloudflare:workers';
import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { menuWrite } from '~/modules/catalogue/actions';
import { CONTAINER_IDS, FRAMING_IDS, LOOK_IDS } from './photos/looks';
import { aiSlot, discardItemPhoto, enhanceItemPhoto, finishItemPhoto, restoreItemPhoto, saveCategoryContainers, saveMenuLook, useItemPhoto } from './photos/service';
import { suggestTranslations } from './translate/service';

const id = z.string().min(1).max(64);
const look = z.object({ look: z.enum(LOOK_IDS), framing: z.enum(FRAMING_IDS) });
const container = z.enum(CONTAINER_IDS);
const O = can('menu');

/**
 * AI menu photos (issue #11, D83). Making one changes nothing on the menu; switching between it and staff's own does, and
 * so can discarding it, so those tell every screen to refresh.
 */
export const photoActions = {
  enhancePhoto: defineAction({
    input: z.object({ itemId: id, just: look.optional(), container: container.optional() }),
    handler: guarded(O, ({ itemId, just, container }, ctx) => {
      const making = enhanceItemPhoto(ctx, itemId, just, container);
      // It's paid for once it starts, so it's kept even if they leave the page meanwhile.
      waitUntil(making.catch(() => {}));
      return making;
    }),
  }),
  /** How a photo that's being made is getting on, for a page that didn't start it (or was refreshed). */
  photoSlot: defineAction({ input: z.object({ itemId: id }), handler: guarded(O, ({ itemId }, ctx) => aiSlot(ctx, itemId)) }),
  finishPhoto: defineAction({
    accept: 'form',
    input: z.object({ itemId: id, id, image: z.instanceof(File) }),
    handler: guarded(O, ({ itemId, id, image }, ctx) => finishItemPhoto(ctx, itemId, id, image)),
  }),
  /** The look for the whole menu (#15). It changes nothing on the menu by itself. */
  saveLook: defineAction({ accept: 'form', input: look, handler: guarded(O, (chosen, ctx) => saveMenuLook(ctx, chosen)) }),
  /** What each category is served in (D87): the two lists go in pairs, in page order. */
  saveContainers: defineAction({
    accept: 'form',
    input: z.object({ category: z.array(id), container: z.array(container) }).refine((v) => v.category.length === v.container.length),
    handler: guarded(O, ({ category, container }, ctx) => saveCategoryContainers(ctx, category.map((id, i) => ({ id, container: container[i]! })))),
  }),
  usePhoto: defineAction({ input: z.object({ itemId: id, compared: z.boolean().default(false) }), handler: menuWrite(O, ({ itemId, compared }, ctx) => useItemPhoto(ctx, itemId, compared)) }),
  restorePhoto: defineAction({ input: z.object({ itemId: id }), handler: menuWrite(O, ({ itemId }, ctx) => restoreItemPhoto(ctx, itemId)) }),
  discardPhoto: defineAction({ input: z.object({ itemId: id }), handler: menuWrite(O, ({ itemId }, ctx) => discardItemPhoto(ctx, itemId)) }),
  /** Translations page (#32): suggestions for one language's blank boxes; the owner checks them and saves. */
  suggestTranslations: defineAction({
    input: z.object({ lang: z.enum(['pl', 'es', 'fr']) }),
    handler: guarded(O, ({ lang }, ctx) => suggestTranslations(ctx, lang)),
  }),
};

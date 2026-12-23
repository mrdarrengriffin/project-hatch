import { actions } from 'astro:actions';
import type { PhotoLook } from '~/modules/ai/photos/looks';
import type { AiPhoto } from '~/modules/ai/photos/service';
import { finishPhoto } from './finish-photo';

/** The browser's side of AI menu photos (issue #11, D83): make one, and finish it here, so it's kept as customers would see it. */

/** Make a dish's AI photo, in the menu's look or `just` for this dish; a string is the line to show staff instead (refused, or an error). */
export async function makeAiPhoto(itemId: string, just?: PhotoLook): Promise<AiPhoto | string> {
  const { data, error } = await actions.menu.enhancePhoto({ itemId, just });
  if (error) return error.message;
  if ('refused' in data) return data.refused;
  return finishAiPhoto(itemId, data);
}

/** Finish a photo and keep the result. Also for one left unfinished, when the page was closed while it was being made. */
export async function finishAiPhoto(itemId: string, photo: AiPhoto): Promise<AiPhoto | string> {
  try {
    const image = await finishPhoto(photo.url, photo.finish);
    const form = new FormData();
    form.set('itemId', itemId);
    form.set('id', photo.id);
    form.set('image', new File([image], `photo.${image.type === 'image/webp' ? 'webp' : 'png'}`, { type: image.type }));
    const { data, error } = await actions.menu.finishPhoto(form);
    return error ? error.message : data;
  } catch {
    return 'The new photo is saved, but couldn’t be shown. Load the page again.';
  }
}

/** `<photo-slot>` (`PhotoSlot.astro`), for the pages around it. */
export interface PhotoSlotElement extends HTMLElement {
  /** It has an AI photo, so another can't be made. */
  readonly full: boolean;
  enhance(): Promise<void>;
}

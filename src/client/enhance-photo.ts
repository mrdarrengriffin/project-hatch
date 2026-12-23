import { actions } from 'astro:actions';
import type { ContainerId, PhotoLook } from '~/modules/ai/photos/looks';
import type { AiPhoto } from '~/modules/ai/photos/service';
import { finishPhoto } from './finish-photo';

/** The browser's side of AI menu photos (issue #11, D83): make one, and finish it here, so it's kept as customers would see it. */

/** Make a dish's AI photo, in the menu's look or `just` for this dish, in what its category is served in or `container`; a string is the line to show staff instead (refused, or an error). */
export async function makeAiPhoto(itemId: string, just?: PhotoLook, container?: ContainerId): Promise<AiPhoto | string> {
  const { data, error } = await actions.menu.enhancePhoto({ itemId, just, container });
  if (error) return error.message;
  if ('refused' in data) return data.refused;
  return finishAiPhoto(itemId, data);
}

/** Wait for a photo that's already being made, asked for on another page or before a refresh. Null: it's gone. */
export async function waitForAiPhoto(itemId: string): Promise<AiPhoto | string | null> {
  // The server gives up on one after three minutes, and says so.
  for (const until = Date.now() + 4 * 60_000; Date.now() < until; ) {
    await new Promise((r) => setTimeout(r, 2500));
    const { data } = await actions.menu.photoSlot({ itemId });
    if (!data || data.making) continue; // no answer: a dropped connection, so ask again
    if (!data.photo) return data.problem;
    return data.photo.finished ? data.photo : finishAiPhoto(itemId, data.photo);
  }
  return 'This is taking longer than it should. Load the page again.';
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
  /** It has an AI photo, or one on its way, so another can't be made. */
  readonly full: boolean;
  enhance(): Promise<void>;
}

import { actions } from 'astro:actions';
import { finishPhoto } from './finish-photo';

/**
 * The browser's side of AI menu photos (issue #11), shared by the item page and "Enhance all photos": ask the server
 * to enhance, finish the result here, then use or discard it.
 */

export type Enhanced = { id: string; before: string; after: string; finished: Blob };

/** Enhance an item's photo; a string is the line to show staff instead (refused, or an error). */
export async function enhanceItem(itemId: string): Promise<Enhanced | string> {
  const { data, error } = await actions.menu.enhancePhoto({ itemId });
  if (error) return error.message;
  if ('refused' in data) return data.refused;
  try {
    const finished = await finishPhoto(data.after, { studio: data.prompt === 'studio', transparent: data.transparent });
    return { id: data.id, before: data.before, after: URL.createObjectURL(finished), finished };
  } catch {
    return 'The result couldn’t be shown. Please try again.';
  }
}

/** Make the finished result the item's photo; returns an error line, or null when done. */
export async function useEnhanced(result: Enhanced): Promise<string | null> {
  const form = new FormData();
  const ext = result.finished.type === 'image/webp' ? 'webp' : 'png';
  form.set('id', result.id);
  form.set('image', new File([result.finished], `photo.${ext}`, { type: result.finished.type }));
  const { error } = await actions.menu.usePhoto(form);
  return error ? error.message : null;
}

/** Keep the staff's own photo. */
export async function discardEnhanced(result: Enhanced): Promise<void> {
  await actions.menu.discardPhoto({ id: result.id });
  URL.revokeObjectURL(result.after);
}

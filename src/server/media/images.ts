import { AppError } from '~/server/errors';
import { log } from '~/server/log';
/** Largest photo the server accepts. The admin resizes photos in the browser first, so most are far smaller. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageType = 'jpg' | 'png' | 'webp';
export const IMAGE_CONTENT_TYPES: Record<ImageType, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Identify a photo by its first bytes; the browser-supplied type and filename aren't trusted. */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  const at = (i: number, ...sig: number[]) => sig.every((b, k) => bytes[i + k] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'webp'; // RIFF....WEBP
  return null;
}

/**
 * R2 keys are `<tenant id>/<uuid>.<ext>`; the public URL carries only the file name, and the media route
 * puts the tenant from the request back in front, so one truck can never serve another's objects.
 */
export function newImageKey(tenantId: string, type: ImageType): string {
  return `${tenantId}/${crypto.randomUUID()}.${type}`;
}

const FILE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

/** `/media/<file>` for a stored key, or null when there is no photo. */
export function imageUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  const file = key.slice(key.indexOf('/') + 1);
  return FILE_NAME.test(file) ? `/media/${file}` : null;
}

/** The R2 key for a requested file name in this tenant, or null if the name isn't one we'd issue. */
export function mediaKey(tenantId: string, file: string): string | null {
  return FILE_NAME.test(file) ? `${tenantId}/${file}` : null;
}

export class ImageError extends AppError {}

/** Check an uploaded photo, store it in R2 and return its key. */
export async function storeImage(bucket: R2Bucket, tenantId: string, file: File): Promise<string> {
  if (file.size > MAX_IMAGE_BYTES) throw new ImageError('That photo is too large (5 MB at most).');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) throw new ImageError('Photos must be JPEG, PNG or WebP.');
  const key = newImageKey(tenantId, type);
  await bucket.put(key, bytes, { httpMetadata: { contentType: IMAGE_CONTENT_TYPES[type] } });
  return key;
}

/**
 * After a save, the photo no longer used: the old one when it was replaced or removed. `undefined` means the photo
 * wasn't touched, so nothing goes (the old one is still in use).
 */
export function replacedImage(oldKey: string | null, newKey: string | null | undefined): string | null {
  return newKey !== undefined && oldKey && oldKey !== newKey ? oldKey : null;
}

/** Best effort: a leftover object costs pennies, a failed save costs the owner their edit. */
export async function deleteImages(bucket: R2Bucket, keys: (string | null | undefined)[]): Promise<void> {
  const list = keys.filter((k): k is string => !!k);
  if (!list.length) return;
  try {
    await bucket.delete(list);
  } catch (e) {
    log.error('Could not delete images', e, { keys: list });
  }
}

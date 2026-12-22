import type { ImageType } from '~/server/media/images';

/**
 * The check before every enhance (`docs/ai-photos.md`, step 1): size in code, then a cheap vision model says whether
 * it's food, whether the food runs off the edges (a close-up) and whether it's blurry. Photos that would come out
 * badly are turned away with a friendly line instead, and cost only the check.
 */

/** The vision model for the check: right on 12 of 13 test photos, about £0.0003 a check (`docs/ai-photos.md`). */
export const CHECK_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

/**
 * Shorter side, in pixels, below which a photo is turned away. Models invent some texture from about 530 px down (the
 * 456 px stew in the tests), but the owner sees the result before keeping it, so only the tiniest are refused.
 */
export const MIN_PHOTO_SIDE = 400;

export interface PhotoCheck {
  food: boolean;
  cutOff: boolean;
  blurry: boolean;
}

/** The check's answer, or null if it didn't answer in the asked shape. Some models wrap JSON in a code fence. */
export function parseCheck(text: unknown): PhotoCheck | null {
  const raw = typeof text === 'string' ? text : JSON.stringify(text ?? null);
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  try {
    const v = JSON.parse(json) as Record<string, unknown>;
    if (typeof v.food !== 'boolean' || typeof v.cutOff !== 'boolean' || typeof v.blurry !== 'boolean') return null;
    return { food: v.food, cutOff: v.cutOff, blurry: v.blurry };
  } catch {
    return null;
  }
}

export type PhotoPlan = { prompt: 'studio' | 'closeup' } | { refused: string };

/** What to do with a photo, given its size and the check (null when the check failed: carry on as normal). */
export function planFor(size: { width: number; height: number } | null, check: PhotoCheck | null): PhotoPlan {
  if (size && Math.min(size.width, size.height) < MIN_PHOTO_SIDE) {
    return { refused: 'This photo is quite small, so the result would look smudgy. A larger photo will give a much better result.' };
  }
  if (check && !check.food) return { refused: 'This doesn’t look like a photo of food. Try a photo of the dish itself.' };
  if (check?.blurry) return { refused: 'This photo looks blurry. A sharper photo will give a much better result.' };
  return { prompt: check?.cutOff ? 'closeup' : 'studio' };
}

/** Width and height from a JPEG, PNG or WebP's header, or null if it can't be read. */
export function imageSize(bytes: Uint8Array, type: ImageType): { width: number; height: number } | null {
  const u16 = (i: number) => (bytes[i]! << 8) | bytes[i + 1]!;
  const u16le = (i: number) => bytes[i]! | (bytes[i + 1]! << 8);
  const u32 = (i: number) => ((bytes[i]! << 24) | (bytes[i + 1]! << 16) | (bytes[i + 2]! << 8) | bytes[i + 3]!) >>> 0;
  if (type === 'png') return bytes.length >= 24 ? { width: u32(16), height: u32(20) } : null;
  if (type === 'webp') {
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === 'VP8 ' && bytes.length >= 30) return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (chunk === 'VP8L' && bytes.length >= 25) {
      const b = (i: number) => bytes[21 + i]!;
      return { width: 1 + (((b(1) & 0x3f) << 8) | b(0)), height: 1 + (((b(3) & 0xf) << 10) | (b(2) << 2) | ((b(1) & 0xc0) >> 6)) };
    }
    if (chunk === 'VP8X' && bytes.length >= 30) {
      const u24 = (i: number) => bytes[i]! | (bytes[i + 1]! << 8) | (bytes[i + 2]! << 16);
      return { width: 1 + u24(24), height: 1 + u24(27) };
    }
    return null;
  }
  // JPEG: walk the segments to the frame header (SOFn, except DHT/JPG/DAC which share the range).
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: u16(i + 7), height: u16(i + 5) };
    i += 2 + u16(i + 2);
  }
  return null;
}

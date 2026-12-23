import type { ImageType } from '~/server/media/images';
import { framingFor, lookById, lookName, type ContainerId, type DishView, type FramingId, type PhotoLook } from './looks';
import type { PhotoFaults } from './prompts';

/**
 * The check before every enhance (`docs/ai-photos.md`, step 1): size in code, then a cheap vision model says whether
 * what it's looking at: food or not, cut off, blurry, dark, how it was taken and whether any food is missing. Photos that would come out
 * badly are turned away with a friendly line instead, and cost only the check.
 */

/**
 * The vision model for the check (D81): spots food lost to a bad background removal and how blurry a photo is, which the
 * Llama model used before missed. About $0.0004 a check (`docs/ai-photos.md`).
 */
export const CHECK_MODEL = 'anthropic/claude-haiku-5.5';

/**
 * Shorter side, in pixels, below which a photo is turned away. Models invent some texture from about 530 px down (the
 * 456 px stew in the tests), but the owner sees the result before keeping it, so only the tiniest are refused.
 */
export const MIN_PHOTO_SIDE = 400;

export interface PhotoCheck extends DishView {
  food: boolean;
  cutOff: boolean;
  soft: 'no' | 'slightly' | 'badly';
  dark: boolean;
  blankWhite: boolean;
  /** Where background removal erased some food, when the check is sure; else null. */
  missing: string | null;
}

/** How sure the check must be before Hatch asks for a repair: a repair is a guess at what was there. */
const SURE = 70;

const oneOf = <T extends string>(v: unknown, options: readonly T[], otherwise: T): T => (options.includes(v as T) ? (v as T) : otherwise);

/**
 * The check's answer, or null if it didn't answer in the asked shape. Some models wrap JSON in a code fence. Only the
 * first two answers are needed; the rest fall back to "nothing special".
 */
export function parseCheck(text: unknown): PhotoCheck | null {
  const raw = typeof text === 'string' ? text : JSON.stringify(text ?? null);
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  try {
    const v = JSON.parse(json) as Record<string, unknown>;
    if (typeof v.food !== 'boolean' || typeof v.cutOff !== 'boolean') return null;
    // The place goes into the enhance prompt, so only plain words, and not many.
    const where = String(v.damagedWhere ?? '').replace(/[^\p{L}\p{N} ,'-]/gu, '').trim().slice(0, 80);
    const damaged = v.damaged === true && v.blankWhite === true && Number(v.damagedSure) >= SURE && where !== '' && where !== 'none';
    return {
      food: v.food,
      cutOff: v.cutOff,
      angle: oneOf(v.angle, ['above', 'angled', 'front'], 'angled'),
      openTop: v.openTop === true,
      bowl: v.bowl === true,
      soft: oneOf(v.soft, ['no', 'slightly', 'badly'], 'no'),
      dark: v.dark === true,
      blankWhite: v.blankWhite === true,
      missing: damaged ? where : null,
    };
  } catch {
    return null;
  }
}

export type PhotoPlan =
  | { refused: string }
  | {
      prompt: 'studio' | 'scene' | 'closeup';
      framing: FramingId;
      faults: PhotoFaults;
      /** What staff should know about the result, e.g. why it isn't framed as asked. */
      notes: string[];
    };

/** What to do with a photo, given its size, the look asked for and the check (null when it failed: carry on as normal). */
export function planFor(size: { width: number; height: number } | null, check: PhotoCheck | null, wanted: PhotoLook, servedIn: ContainerId = 'same'): PhotoPlan {
  if (size && Math.min(size.width, size.height) < MIN_PHOTO_SIDE) {
    return { refused: 'This photo is quite small, so the result would look smudgy. A larger photo will give a much better result.' };
  }
  if (check && !check.food) return { refused: 'This doesn’t look like a photo of food. Try a photo of the dish itself.' };
  if (check?.soft === 'badly') return { refused: 'This photo looks blurry. A sharper photo will give a much better result.' };
  // Dark as well as soft: the models guess at what they can't see, and in the tests carrot became tomato.
  if (check?.soft === 'slightly' && check.dark) return { refused: 'This photo is dark and a little blurry, so the food could come out wrong. Take it again in better light.' };
  const none: PhotoFaults = { blankWhite: false, soft: false, missing: null };
  if (check?.cutOff) {
    return {
      prompt: 'closeup',
      framing: wanted.framing,
      faults: none,
      notes: [`The food runs off the edge of this photo, so it’s been tidied up as a close-up. For “${lookName(wanted, servedIn)}”, take one with the whole dish in it.`],
    };
  }
  if (lookById(wanted.look).cutout) return { prompt: 'studio', framing: wanted.framing, faults: none, notes: [] };
  const { framing, why } = framingFor(wanted.framing, check, servedIn);
  const faults: PhotoFaults = { blankWhite: check?.blankWhite ?? false, soft: check?.soft === 'slightly', missing: check?.missing ?? null };
  return { prompt: 'scene', framing, faults, notes: why ? [why] : [] };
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

/**
 * Finishing an AI menu photo in the browser (`docs/ai-photos.md`, step 4), the same for every item: models frame
 * inconsistently, so the result is trimmed to the food and its container, then scaled and centred with the same
 * margin. Transparent results lose the faint haze one model leaves in the background. Close-ups are kept as they are.
 */
import type { FramingId } from '~/modules/ai/photos/looks';

/** Side of a finished photo, in pixels (what the models return). */
export const FINISHED_SIDE = 1024;
/** Share of the side the food and container fill, as the prompt asks. */
export const FILL = 0.8;
/** Alpha below this is background haze (one model left 2-5 %). */
const HAZE_ALPHA = 24;
/** All channels at least this light counts as the white background. */
const WHITE = 244;

/** Make near-transparent pixels fully transparent. Changes `data` in place. */
export function clearHaze(data: Uint8ClampedArray): void {
  for (let i = 3; i < data.length; i += 4) if (data[i]! < HAZE_ALPHA) data[i] = 0;
}

/**
 * Models' "pure white" comes back a shade off (253), which shows as a box against the margin. Turn the near-white
 * background reached from the edges into pure white; light parts of the food aren't reached. Changes `data` in place.
 */
export function whitenBackground(data: Uint8ClampedArray, width: number, height: number): void {
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const visit = (p: number) => {
    if (seen[p]) return;
    seen[p] = 1;
    if (isBackground(data, p * 4, false)) stack.push(p);
  };
  for (let x = 0; x < width; x++) visit(x), visit((height - 1) * width + x);
  for (let y = 0; y < height; y++) visit(y * width), visit(y * width + width - 1);
  while (stack.length) {
    const p = stack.pop()!;
    data.fill(255, p * 4, p * 4 + 3);
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }
}

const isBackground = (data: Uint8ClampedArray, i: number, transparent: boolean) =>
  transparent ? data[i + 3]! < HAZE_ALPHA : data[i]! >= WHITE && data[i + 1]! >= WHITE && data[i + 2]! >= WHITE;

/**
 * The box around the food: rows and columns with a few foreground pixels in them, so a stray speck near an edge
 * doesn't widen it. Null when there's nothing but background.
 */
export function contentBox(data: Uint8ClampedArray, width: number, height: number, transparent: boolean) {
  const rows = new Uint32Array(height);
  const cols = new Uint32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isBackground(data, (y * width + x) * 4, transparent)) {
        rows[y]!++;
        cols[x]!++;
      }
    }
  }
  const minRun = Math.max(3, Math.round(Math.min(width, height) * 0.005));
  const first = (counts: Uint32Array) => counts.findIndex((n) => n >= minRun);
  const last = (counts: Uint32Array) => counts.length - 1 - [...counts].reverse().findIndex((n) => n >= minRun);
  const top = first(rows);
  const left = first(cols);
  if (top < 0 || left < 0) return null;
  const bottom = last(rows);
  const right = last(cols);
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** How a cut-out is framed: how much of the side the dish fills, and how far across its middle is. */
const FRAMES: Partial<Record<FramingId, { fill: number; across: number }>> = { close: { fill: 0.96, across: 0.5 }, side: { fill: 0.55, across: 2 / 3 } };

/** Where the box goes on the finished square: scaled to fill its share of the side on its longer edge. */
export function placement(box: { width: number; height: number }, framing: FramingId = 'centre', side = FINISHED_SIDE) {
  const { fill, across } = FRAMES[framing] ?? { fill: FILL, across: 0.5 };
  const scale = (side * fill) / Math.max(box.width, box.height);
  const width = Math.round(box.width * scale);
  const height = Math.round(box.height * scale);
  return { x: Math.round(side * across - width / 2), y: Math.round((side - height) / 2), width, height };
}

/**
 * Finish a result: cut-outs (`studio`) are trimmed and framed, on white or with no background; scenes and close-ups
 * are only re-encoded. Returns a WebP (PNG where the browser can't make WebP).
 */
export async function finishPhoto(url: string, opts: { studio: boolean; transparent: boolean; noBackground: boolean; framing: FramingId }): Promise<Blob> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const source = document.createElement('canvas');
  source.width = bitmap.width;
  source.height = bitmap.height;
  const sctx = source.getContext('2d', { willReadFrequently: true })!;
  sctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  let out = source;
  if (opts.studio) {
    const pixels = sctx.getImageData(0, 0, source.width, source.height);
    if (opts.transparent) clearHaze(pixels.data);
    else whitenBackground(pixels.data, source.width, source.height);
    sctx.putImageData(pixels, 0, 0);
    const box = contentBox(pixels.data, source.width, source.height, opts.transparent);
    if (box) {
      out = document.createElement('canvas');
      out.width = out.height = FINISHED_SIDE;
      const octx = out.getContext('2d')!;
      if (!opts.noBackground) {
        octx.fillStyle = '#ffffff';
        octx.fillRect(0, 0, FINISHED_SIDE, FINISHED_SIDE);
      }
      const at = placement(box, opts.framing);
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(source, box.x, box.y, box.width, box.height, at.x, at.y, at.width, at.height);
    }
  }
  const encode = (type: string) => new Promise<Blob | null>((resolve) => out.toBlob(resolve, type, 0.9));
  const webp = await encode('image/webp');
  const blob = webp?.type === 'image/webp' ? webp : await encode('image/png');
  if (!blob) throw new Error('Could not encode the finished photo');
  return blob;
}

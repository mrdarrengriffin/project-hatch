import type { Bitmap } from '~/providers/printers/document';

/**
 * A business's logo, made ready in the browser from whatever they upload: a tidy colour copy for screens, and black and
 * white ones for receipts, at both paper widths. How dark is dark is worked out from the picture, never asked.
 */
const MAX_SIDE = 800;
/** On 80 mm paper, in dots: 30 mm. */
const MAX_PRINT_HEIGHT = 240;
const DARK = '#161616';

const luminance = (d: ArrayLike<number>, i: number) => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** The part that isn't see-through, so a logo saved with wide empty edges isn't shown tiny. Null: nothing to see. */
export function visibleBox(data: ArrayLike<number>, w: number, h: number): { x: number; y: number; width: number; height: number } | null {
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]! > 12) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** A pale logo on nothing (made for a dark background): it would vanish on white, so it needs its own dark one. */
export function needsDark(data: ArrayLike<number>): boolean {
  let [seen, clear, light] = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) clear++;
    else if (seen++, luminance(data, i) > 200) light++;
  }
  return clear > data.length / 4 / 20 && light > seen * 0.6;
}

/** Shades of grey, 0 black to 255 white, over white. */
export function greys(data: ArrayLike<number>): Float32Array {
  const out = new Float32Array(data.length / 4);
  for (let i = 0; i < out.length; i++) {
    const a = data[i * 4 + 3]! / 255;
    out[i] = luminance(data, i * 4) * a + 255 * (1 - a);
  }
  return out;
}

/** On a dark background: printed the other way round, so it isn't a slab of black that eats the paper roll. */
export function darkEdges(grey: Float32Array, w: number, h: number): boolean {
  let [dark, all] = [0, 0];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x += y === 0 || y === h - 1 ? 1 : Math.max(1, w - 1)) if (all++, grey[y * w + x]! < 90) dark++;
  return dark > all * 0.8;
}

/** Many shades (a photo, a gradient) print best as dots; a flat logo as solid black. */
export function manyShades(grey: Float32Array): boolean {
  const buckets = new Uint32Array(32);
  for (const g of grey) buckets[Math.min(31, g >> 3)]!++;
  return [...buckets].filter((n) => n > grey.length * 0.01).length > 9;
}

/** Where dark meets light in this picture (Otsu's method), so a pale colour still prints and a grey haze doesn't. */
export function threshold(grey: Float32Array): number {
  const counts = new Float64Array(256);
  for (const g of grey) counts[Math.max(0, Math.min(255, Math.round(g)))]!++;
  let total = 0;
  counts.forEach((n, v) => (total += n * v));
  let [below, sum, best, at] = [0, 0, -1, 128];
  for (let v = 0; v < 255; v++) {
    below += counts[v]!;
    sum += v * counts[v]!;
    const above = grey.length - below;
    if (!below || !above) continue;
    const between = below * above * (sum / below - (total - sum) / above) ** 2;
    if (between > best) (best = between), (at = v + 1);
  }
  return at;
}

/** Black and white, one bit a dot. `shaded` passes each dot's rounding on to its neighbours (Floyd–Steinberg). */
export function toBits(source: Float32Array, w: number, h: number, shaded: boolean): Uint8Array {
  const grey = Float32Array.from(source);
  const cut = shaded ? 128 : threshold(grey);
  const row = Math.ceil(w / 8);
  const bytes = new Uint8Array(row * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const black = grey[i]! < cut;
      if (black) bytes[y * row + (x >> 3)]! |= 0x80 >> (x & 7);
      if (!shaded) continue;
      const err = grey[i]! - (black ? 0 : 255);
      if (x + 1 < w) grey[i + 1]! += (err * 7) / 16;
      if (y + 1 < h) {
        if (x > 0) grey[i + w - 1]! += (err * 3) / 16;
        grey[i + w]! += (err * 5) / 16;
        if (x + 1 < w) grey[i + w + 1]! += err / 16;
      }
    }
  return bytes;
}

function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return { canvas, g: canvas.getContext('2d', { willReadFrequently: true })! };
}

export function loadPicture(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file couldn’t be opened as a picture.'));
    img.src = typeof src === 'string' ? src : URL.createObjectURL(src);
  });
}

/** The copy screens show: empty edges trimmed, at most 800 px, and a pale logo on its own dark background. */
export function tidyLogo(img: HTMLImageElement, vector: boolean): HTMLCanvasElement {
  const side = Math.max(img.naturalWidth, img.naturalHeight) || 1;
  const scale = vector ? MAX_SIDE / side : Math.min(1, MAX_SIDE / side);
  const whole = canvasOf((img.naturalWidth || 1) * scale, (img.naturalHeight || 1) * scale);
  whole.g.drawImage(img, 0, 0, whole.canvas.width, whole.canvas.height);
  const { data, width, height } = whole.g.getImageData(0, 0, whole.canvas.width, whole.canvas.height);
  const box = visibleBox(data, width, height);
  if (!box) throw new Error('That picture is empty.');
  const dark = needsDark(data);
  const pad = dark ? Math.round(Math.max(box.width, box.height) * 0.08) : 0;
  const out = canvasOf(box.width + pad * 2, box.height + pad * 2);
  if (dark) (out.g.fillStyle = DARK), out.g.fillRect(0, 0, out.canvas.width, out.canvas.height);
  out.g.drawImage(whole.canvas, box.x, box.y, box.width, box.height, pad, pad, box.width, box.height);
  return out.canvas;
}

/** A canvas as a file to upload: WebP where the browser can, else PNG. Both keep see-through parts. */
export async function logoFile(canvas: HTMLCanvasElement): Promise<File> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.92));
  if (!blob) throw new Error('That picture couldn’t be saved.');
  return new File([blob], blob.type === 'image/webp' ? 'logo.webp' : 'logo.png', { type: blob.type });
}

/** Draw a logo in the middle of a strip of paper `width` dots across. `shaded` null: decided from the picture. */
export function printedLogo(logo: CanvasImageSource & { width: number; height: number }, width: number, shaded: boolean | null): { bitmap: Bitmap; shaded: boolean } {
  const scale = Math.min(width / logo.width, (MAX_PRINT_HEIGHT * (width / 576)) / logo.height);
  const own = canvasOf(logo.width * scale, logo.height * scale);
  const [w, h] = [own.canvas.width, own.canvas.height];
  own.g.drawImage(logo, 0, 0, w, h);
  let grey = greys(own.g.getImageData(0, 0, w, h).data);
  if (darkEdges(grey, w, h)) grey = grey.map((v) => 255 - v);
  const dots = shaded ?? manyShades(grey);
  const page = new Float32Array(width * h).fill(255);
  const left = Math.floor((width - w) / 2);
  for (let y = 0; y < h; y++) page.set(grey.subarray(y * w, (y + 1) * w), y * width + left);
  let text = '';
  for (const b of toBits(page, width, h, dots)) text += String.fromCharCode(b);
  return { bitmap: { width, height: h, data: btoa(text) }, shaded: dots };
}

export function drawPrinted(canvas: HTMLCanvasElement, b: Bitmap): void {
  canvas.width = b.width;
  canvas.height = b.height;
  const g = canvas.getContext('2d')!;
  const out = g.createImageData(b.width, b.height);
  const bytes = Uint8Array.from(atob(b.data), (c) => c.charCodeAt(0));
  const row = Math.ceil(b.width / 8);
  for (let y = 0; y < b.height; y++)
    for (let x = 0; x < b.width; x++) {
      const i = (y * b.width + x) * 4;
      out.data[i] = out.data[i + 1] = out.data[i + 2] = bytes[y * row + (x >> 3)]! & (0x80 >> (x & 7)) ? 0 : 255;
      out.data[i + 3] = 255;
    }
  g.putImageData(out, 0, 0);
}

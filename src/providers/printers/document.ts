/**
 * What gets printed, independent of the printer (D33). Core builds a `PrintDocument` (receipt, test slip, claim
 * slip); a printer provider turns it into the bytes its printers understand, laid out for the paper width it
 * reports. Keep blocks to things every receipt printer can do; a provider ignores what its printers can't.
 */

export type Align = 'left' | 'center' | 'right';

export type Block =
  /** A paragraph, wrapped to the paper width. `size` 2 or 3 prints double/triple width and height; `indent` is in characters. */
  | { type: 'text'; text: string; align?: Align; bold?: boolean; underline?: boolean; size?: 1 | 2 | 3; invert?: boolean; small?: boolean; indent?: number }
  /** Left text and right text on one line ("2 x Burger ........ £9.00"); the left side wraps if it's long. */
  | { type: 'row'; left: string; right: string; bold?: boolean; size?: 1 | 2 }
  /** A full-width line of `char` (default "-"). */
  | { type: 'rule'; char?: string }
  | { type: 'feed'; lines?: number }
  | { type: 'qr'; data: string; cellSize?: number }
  /** A Code 128 barcode with its text printed underneath. */
  | { type: 'barcode'; data: string; height?: number }
  /** A PDF417 2D barcode (holds more than a QR code at the same width; some scanners prefer it). */
  | { type: 'pdf417'; data: string }
  /** A black-and-white picture (logo), centred; scaled down if wider than the paper. */
  | { type: 'image'; image: Bitmap; narrow?: Bitmap }
  /** Sound the printer's buzzer (or an external one), `times` beeps. */
  | { type: 'buzzer'; times?: number }
  | { type: 'cut' };

export interface PrintDocument {
  blocks: Block[];
  /** Open the cash drawer when the job prints (cash orders). */
  openDrawer?: boolean;
}

/**
 * A 1-bit picture: rows of bits, 1 = black, most significant bit leftmost, each row padded to whole bytes,
 * base64 encoded. Made in the browser from an uploaded logo (canvas) or generated (test patterns).
 */
export interface Bitmap {
  width: number;
  height: number;
  data: string;
}

/** Bytes per row of a bitmap. */
export const rowBytes = (width: number) => Math.ceil(width / 8);

export function bitmapBytes(b: Bitmap): Uint8Array {
  return Uint8Array.from(atob(b.data), (c) => c.charCodeAt(0));
}

export function toBitmap(width: number, height: number, black: (x: number, y: number) => boolean): Bitmap {
  const rb = rowBytes(width);
  const bytes = new Uint8Array(rb * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (black(x, y)) bytes[y * rb + (x >> 3)]! |= 0x80 >> (x & 7);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return { width, height, data: btoa(s) };
}

/** Fit a bitmap to `maxWidth` dots (nearest neighbour, keeping the shape), centred on a `maxWidth`-wide canvas. */
export function fitBitmap(b: Bitmap, maxWidth: number): Bitmap {
  const src = bitmapBytes(b);
  const srb = rowBytes(b.width);
  const scale = Math.min(1, maxWidth / b.width);
  const w = Math.max(1, Math.round(b.width * scale));
  const h = Math.max(1, Math.round(b.height * scale));
  const left = Math.floor((maxWidth - w) / 2);
  return toBitmap(maxWidth, h, (x, y) => {
    const sx = Math.floor((x - left) / scale);
    if (x < left || sx >= b.width) return false;
    const sy = Math.min(b.height - 1, Math.floor(y / scale));
    return (src[sy * srb + (sx >> 3)]! & (0x80 >> (sx & 7))) !== 0;
  });
}

/**
 * Text with nothing in it a printer could take as a command: control characters (a cash drawer signal, an escape
 * sequence) become spaces. A customer types their own name, so text is never trusted (D75).
 */
export const printable = (text: string): string => text.replace(/\p{Cc}/gu, ' ');

/** Word-wrap to `width` characters, breaking long words. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (w.length > width) {
        if (line) out.push(line), (line = '');
        out.push(w.slice(0, width));
        w = w.slice(width);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= width) line += ` ${w}`;
      else out.push(line), (line = w);
    }
    out.push(line);
  }
  return out;
}

/** A left/right row: the right text sits at the end of the last line; the left side wraps before it. */
export function row(left: string, right: string, width: number): string[] {
  const lines = wrap(left, width);
  let last = lines.pop() ?? '';
  // No room for the right text beside the last line: it goes on a line of its own.
  if (last.length + 1 + right.length > width) lines.push(last), (last = '');
  return [...lines, last + ' '.repeat(Math.max(1, width - last.length - right.length)) + right];
}

export function align(line: string, how: Align | undefined, width: number): string {
  if (how === 'center') return ' '.repeat(Math.max(0, Math.floor((width - line.length) / 2))) + line;
  if (how === 'right') return ' '.repeat(Math.max(0, width - line.length)) + line;
  return line;
}

/** Paper by characters per line: its width, and the part of it that prints (8 dots per mm). 58 mm or 80 mm. */
export const paperFor = (columns: number) => (columns <= 32 ? { mm: 58, dots: 464, print: 384 } : { mm: 80, dots: 640, print: 576 });

/** A block with its text broken into the lines that print. */
export type LaidBlock =
  | (Extract<Block, { type: 'text' }> & { lines: string[] })
  | (Extract<Block, { type: 'row' }> & { lines: string[] })
  | (Extract<Block, { type: 'rule' }> & { lines: string[] })
  | { type: 'image'; image: Bitmap }
  | Exclude<Block, { type: 'text' | 'row' | 'rule' | 'image' }>;

/**
 * The document broken into lines for paper this wide, with pictures fitted to it. Printers and the on-screen preview
 * (#53, D79) both use this, so what staff see breaks where the print does.
 */
export function layOut(doc: PrintDocument, columns: number): LaidBlock[] {
  return doc.blocks.map((b): LaidBlock => {
    switch (b.type) {
      case 'text': {
        const width = Math.floor((b.small ? Math.floor(columns * 1.5) : columns) / (b.size ?? 1));
        const indent = ' '.repeat(b.indent ?? 0);
        return { ...b, lines: wrap(b.text, width - indent.length).map((l) => printable(indent + l)) };
      }
      case 'row':
        return { ...b, lines: row(b.left, b.right, Math.floor(columns / (b.size ?? 1))).map(printable) };
      case 'rule':
        return { ...b, lines: [printable((b.char ?? '-').repeat(columns))] };
      case 'image': {
        const { print } = paperFor(columns);
        return { type: 'image', image: fitBitmap(print <= 384 && b.narrow ? b.narrow : b.image, print) };
      }
      default:
        return b;
    }
  });
}

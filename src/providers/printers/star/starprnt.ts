import { align, bitmapBytes, fitBitmap, printable, row, rowBytes, wrap, type Bitmap, type PrintDocument } from '../document';

/**
 * StarPRNT command bytes (`application/vnd.star.starprnt`) for Star CloudPRNT printers such as the mC-Print2/3
 * and TSP100IV. Commands follow Star's StarPRNT command spec (the same set the legacy plugin used). Text is sent as
 * UTF-8 so "£" and accented names print. Layout (wrapping, columns) is done here, so the printer only sees lines.
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

export const STARPRNT = 'application/vnd.star.starprnt';

class Bytes {
  private parts: number[] = [];
  add(...b: number[]) {
    this.parts.push(...b);
    return this;
  }
  text(s: string) {
    this.parts.push(...new TextEncoder().encode(printable(s)));
    return this;
  }
  line(s: string) {
    return this.text(s).add(LF);
  }
  done(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

const init = [ESC, 0x40];
// Select UTF-8: ESC GS ) U 02 00 30 01, then ESC GS ) U 02 00 40 00 (priority to Latin over CJK).
const utf8 = [ESC, GS, 0x29, 0x55, 0x02, 0x00, 0x30, 0x01, ESC, GS, 0x29, 0x55, 0x02, 0x00, 0x40, 0x00];
const bold = (on: boolean) => [ESC, on ? 0x45 : 0x46];
const invert = (on: boolean) => [ESC, on ? 0x34 : 0x35];
const underline = (on: boolean) => [ESC, 0x2d, on ? 1 : 0];
/** ESC RS F n: font A (12x24 dots) or the smaller font B (8x16), which fits 1.5x the characters. */
const font = (small: boolean) => [ESC, 0x1e, 0x46, small ? 1 : 0];
const alignCmd = (n: 0 | 1 | 2) => [ESC, GS, 0x61, n];
/** ESC i n1 n2: height and width magnification, 0 = normal, 1 = double, 2 = triple. */
const size = (n: number) => [ESC, 0x69, n - 1, n - 1];
const partialCut = [ESC, 0x64, 0x03];

/** ESC b: Code 128 (type 6), text underneath, 2-dot modules (fits 58 mm), `height` in dots (8 per mm). Ends with RS. */
function barcode(data: string, height: number): number[] {
  return [ESC, 0x62, 0x06, 0x02, 0x01, Math.min(255, Math.max(8, height)), ...new TextEncoder().encode(printable(data)), 0x1e];
}

/** PDF417: ECC level 2, 2-dot modules, data (up to 1024 bytes), print. Size left to the printer's defaults. */
function pdf417(data: string): number[] {
  const bytes = new TextEncoder().encode(printable(data)).slice(0, 1024);
  return [...[ESC, GS, 0x78, 0x53, 0x31, 0x02], ...[ESC, GS, 0x78, 0x53, 0x32, 0x02], ...[ESC, GS, 0x78, 0x44, bytes.length & 0xff, bytes.length >> 8, ...bytes], ...[ESC, GS, 0x78, 0x50]];
}

/** ESC GS S 1 xL xH yL yH 0 data: raster image, sent in bands of up to 256 rows. */
function raster(b: Bitmap): number[] {
  const rb = rowBytes(b.width);
  const bytes = bitmapBytes(b);
  const out: number[] = [];
  for (let y = 0; y < b.height; y += 256) {
    const rows = Math.min(256, b.height - y);
    out.push(ESC, GS, 0x53, 0x01, rb & 0xff, rb >> 8, rows & 0xff, rows >> 8, 0x00, ...bytes.subarray(y * rb, (y + rows) * rb));
  }
  return out;
}

/** QR code model 2, error correction M, printed centred. */
function qr(data: string, cell: number): number[] {
  const bytes = new TextEncoder().encode(data);
  const c = Math.min(8, Math.max(1, cell));
  return [
    ...[ESC, GS, 0x79, 0x53, 0x30, 0x02],
    ...[ESC, GS, 0x79, 0x53, 0x31, 0x01],
    ...[ESC, GS, 0x79, 0x53, 0x32, c],
    ...[ESC, GS, 0x79, 0x44, 0x31, 0x00, bytes.length & 0xff, bytes.length >> 8, ...bytes],
    ...[ESC, GS, 0x79, 0x50],
  ];
}

/** Printable width in dots: 48 mm (58 mm paper) or 72 mm (80 mm paper) at 8 dots per mm. */
export const dotsFor = (columns: number) => (columns <= 32 ? 384 : 576);

export function renderStarPrnt(doc: PrintDocument, columns: number): Uint8Array {
  const out = new Bytes().add(...init, ...utf8);
  for (const b of doc.blocks) {
    switch (b.type) {
      case 'text': {
        const n = b.size ?? 1;
        const width = Math.floor((b.small ? Math.floor(columns * 1.5) : columns) / n);
        // The printer aligns, so magnified text centres correctly too.
        out.add(...alignCmd(b.align === 'center' ? 1 : b.align === 'right' ? 2 : 0), ...font(!!b.small), ...size(n), ...bold(!!b.bold), ...underline(!!b.underline), ...invert(!!b.invert));
        for (const l of wrap(b.text, width)) out.line(l);
        out.add(...invert(false), ...underline(false), ...bold(false), ...size(1), ...font(false), ...alignCmd(0));
        break;
      }
      case 'row': {
        const n = b.size ?? 1;
        out.add(...size(n), ...bold(!!b.bold));
        for (const l of row(b.left, b.right, Math.floor(columns / n))) out.line(l);
        out.add(...bold(false), ...size(1));
        break;
      }
      case 'rule':
        out.line((b.char ?? '-').repeat(columns));
        break;
      case 'feed':
        for (let i = 0; i < (b.lines ?? 1); i++) out.add(LF);
        break;
      case 'qr':
        out.add(...alignCmd(1), ...qr(b.data, b.cellSize ?? 5), LF, ...alignCmd(0));
        break;
      case 'image':
        out.add(...raster(fitBitmap(dotsFor(columns) <= 384 && b.narrow ? b.narrow : b.image, dotsFor(columns))));
        break;
      case 'pdf417':
        out.add(...alignCmd(1), ...pdf417(b.data), LF, ...alignCmd(0));
        break;
      case 'barcode':
        out.add(...alignCmd(1), ...barcode(b.data, b.height ?? 64), LF, ...alignCmd(0));
        break;
      case 'cut':
        out.add(...partialCut);
        break;
    }
  }
  return out.done();
}

/** Plain text fallback (`text/plain`) for printers that don't offer StarPRNT. No styles, buzzer or cut. */
export function renderText(doc: PrintDocument, columns: number): Uint8Array {
  const lines: string[] = [];
  for (const b of doc.blocks) {
    if (b.type === 'text') lines.push(...wrap(b.text, columns).map((l) => align(l, b.align, columns)));
    else if (b.type === 'row') lines.push(...row(b.left, b.right, columns));
    else if (b.type === 'rule') lines.push((b.char ?? '-').repeat(columns));
    else if (b.type === 'feed') lines.push(...Array<string>(b.lines ?? 1).fill(''));
    else if (b.type === 'qr' || b.type === 'barcode') lines.push(align(b.data, 'center', columns));
    else if (b.type === 'image') lines.push(align('[logo]', 'center', columns));
    else if (b.type === 'cut') lines.push('', '', '');
  }
  return new TextEncoder().encode(lines.map(printable).join('\n') + '\n');
}

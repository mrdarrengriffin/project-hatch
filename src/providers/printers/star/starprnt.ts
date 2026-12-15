import { align, row, wrap, type PrintDocument } from '../document';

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
    this.parts.push(...new TextEncoder().encode(s));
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
const alignCmd = (n: 0 | 1 | 2) => [ESC, GS, 0x61, n];
/** ESC i n1 n2: height and width magnification, 0 = normal, 1 = double, 2 = triple. */
const size = (n: number) => [ESC, 0x69, n - 1, n - 1];
const partialCut = [ESC, 0x64, 0x03];

/** Buzzer: set circuit 1 to 400 ms on / 200 ms off (units of 20 ms), then ring it `times` times. */
function buzzer(times: number): number[] {
  const t = Math.min(255, Math.max(1, times));
  return [ESC, GS, 0x19, 0x11, 0x01, 20, 10, ESC, GS, 0x19, 0x12, 0x01, t, 0x00];
}

/** ESC b: Code 128 (type 6), text underneath, module width 2, `height` in dots (8 per mm). Data ends with RS. */
function barcode(data: string, height: number): number[] {
  return [ESC, 0x62, 0x06, 0x02, 0x02, Math.min(255, Math.max(8, height)), ...new TextEncoder().encode(data), 0x1e];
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

export function renderStarPrnt(doc: PrintDocument, columns: number): Uint8Array {
  const out = new Bytes().add(...init, ...utf8);
  for (const b of doc.blocks) {
    switch (b.type) {
      case 'text': {
        const n = b.size ?? 1;
        const width = Math.floor(columns / n);
        // The printer aligns, so magnified text centres correctly too.
        out.add(...alignCmd(b.align === 'center' ? 1 : b.align === 'right' ? 2 : 0), ...size(n), ...bold(!!b.bold), ...underline(!!b.underline), ...invert(!!b.invert));
        for (const l of wrap(b.text, width)) out.line(l);
        out.add(...invert(false), ...underline(false), ...bold(false), ...size(1), ...alignCmd(0));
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
      case 'barcode':
        out.add(...alignCmd(1), ...barcode(b.data, b.height ?? 64), LF, ...alignCmd(0));
        break;
      case 'buzzer':
        out.add(...buzzer(b.times ?? 1));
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
    else if (b.type === 'cut') lines.push('', '', '');
  }
  return new TextEncoder().encode(lines.join('\n') + '\n');
}

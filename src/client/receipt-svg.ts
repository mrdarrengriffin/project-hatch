import { bitmapBytes, layOut, paperFor, rowBytes, type Bitmap, type PrintDocument } from '~/providers/printers/document';

/**
 * A receipt drawn on screen (#53, D79) from the same lines the printer is sent. One SVG unit is one printer dot (8 to
 * the millimetre), so the paper, margins and columns are right; the lettering is ours, not the printer's own.
 */
const INK = '#1a1a1a';
const PAPER = '#fdfdfb';
/** Line pitch as the printer leaves it: a 24-dot character and 8 dots of space. */
const LINE = 24;
const GAP = 8;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The 1-bit picture as a BMP address, so it needs no canvas. */
export function bitmapUrl(b: Bitmap): string {
  const from = rowBytes(b.width);
  const to = Math.ceil(from / 4) * 4;
  const out = new Uint8Array(62 + to * b.height);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0x424d); // "BM"
  v.setUint32(2, out.length, true);
  v.setUint32(10, 62, true); // where the picture starts
  v.setUint32(14, 40, true);
  v.setInt32(18, b.width, true);
  v.setInt32(22, -b.height, true); // top row first
  v.setUint16(26, 1, true);
  v.setUint16(28, 1, true); // 1 bit a dot
  v.setUint32(46, 2, true);
  v.setUint32(54, 0xfdfdfb, true); // 0: paper
  v.setUint32(58, 0x1a1a1a, true); // 1: ink
  const bytes = bitmapBytes(b);
  for (let y = 0; y < b.height; y++) out.set(bytes.subarray(y * from, (y + 1) * from), 62 + y * to);
  let s = '';
  for (const x of out) s += String.fromCharCode(x);
  return `data:image/bmp;base64,${btoa(s)}`;
}

export function receiptSvg(doc: PrintDocument, columns: number): string {
  const paper = paperFor(columns);
  const left = (paper.dots - paper.print) / 2;
  let y = 32;
  let body = '';
  const spoken: string[] = [];
  const lines = (text: string[], o: { n?: number; bold?: boolean; invert?: boolean; underline?: boolean; small?: boolean; align?: string } = {}) => {
    const n = o.n ?? 1;
    // The printer's characters: 12 x 24 dots, or 8 x 16 for small text (font B).
    const cell = o.small ? 8 : 12;
    const high = o.small ? 16 : LINE;
    for (const line of text) {
      const chars = [...line];
      const w = chars.length * cell * n;
      const x = left + (o.align === 'center' ? (paper.print - w) / 2 : o.align === 'right' ? paper.print - w : 0);
      if (line.trim()) {
        if (/[\p{L}\p{N}]/u.test(line)) spoken.push(line.trim()); // not the rules
        if (o.invert) body += `<rect x="${x}" y="${y}" width="${w}" height="${high * n}" fill="${INK}"/>`;
        // Each character in its own cell, so columns line up whatever font the screen has.
        const xs = chars.map((_, i) => i * cell + cell / 2).join(' ');
        body += `<text transform="translate(${x} ${y}) scale(${n} ${n * 1.12})" x="${xs}" y="${high * 0.71}" text-anchor="middle" font-size="${cell * 1.625}" font-weight="${o.bold ? 700 : 400}" fill="${o.invert ? PAPER : INK}">${esc(line)}</text>`;
        if (o.underline) body += `<rect x="${x}" y="${y + high * n}" width="${w}" height="2" fill="${INK}"/>`;
      }
      y += high * n + GAP;
    }
  };
  for (const b of layOut(doc, columns)) {
    if (b.type === 'text') lines(b.lines, { ...b, n: b.size });
    else if (b.type === 'row') lines(b.lines, { bold: b.bold, n: b.size });
    else if (b.type === 'rule') lines(b.lines);
    else if (b.type === 'feed') y += (b.lines ?? 1) * (LINE + GAP);
    else if (b.type === 'image') {
      body += `<image href="${bitmapUrl(b.image)}" x="${left}" y="${y}" width="${b.image.width}" height="${b.image.height}"/>`;
      y += b.image.height;
    } else if (b.type === 'cut') y += 24;
    else if (b.type === 'qr' || b.type === 'barcode' || b.type === 'pdf417') lines([`[${b.data}]`], { align: 'center' });
  }
  return `<svg viewBox="0 0 ${paper.dots} ${y}" role="img" aria-label="${esc(`Receipt: ${spoken.join('. ')}`)}">${body}</svg>`;
}

/** Draws a preview into `root` and lets staff switch the paper width; returns a redraw for when something changes. */
export function receiptPreview(root: HTMLElement, columns: number, build: () => PrintDocument): () => void {
  const paper = root.querySelector<HTMLElement>('[data-paper]')!;
  const widths = [...root.querySelectorAll<HTMLElement>('[data-columns]')];
  const draw = () => {
    paper.innerHTML = receiptSvg(build(), columns);
    paper.classList.toggle('narrow', columns <= 32);
    for (const w of widths) w.setAttribute('aria-pressed', String(Number(w.dataset.columns) === columns));
  };
  for (const w of widths)
    w.addEventListener('click', () => {
      columns = Number(w.dataset.columns);
      draw();
    });
  draw();
  return draw;
}

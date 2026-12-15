/**
 * What gets printed, independent of the printer (D33). Core builds a `PrintDocument` (receipt, test slip, claim
 * slip); a printer provider turns it into the bytes its printers understand, laid out for the paper width it
 * reports. Keep blocks to things every receipt printer can do; a provider ignores what its printers can't.
 */

export type Align = 'left' | 'center' | 'right';

export type Block =
  /** A paragraph, wrapped to the paper width. `size` 2 or 3 prints double/triple width and height. */
  | { type: 'text'; text: string; align?: Align; bold?: boolean; underline?: boolean; size?: 1 | 2 | 3; invert?: boolean }
  /** Left text and right text on one line ("2 x Burger ........ £9.00"); the left side wraps if it's long. */
  | { type: 'row'; left: string; right: string; bold?: boolean; size?: 1 | 2 }
  /** A full-width line of `char` (default "-"). */
  | { type: 'rule'; char?: string }
  | { type: 'feed'; lines?: number }
  | { type: 'qr'; data: string; cellSize?: number }
  /** A Code 128 barcode with its text printed underneath. */
  | { type: 'barcode'; data: string; height?: number }
  /** Sound the printer's buzzer (or an external one), `times` beeps. */
  | { type: 'buzzer'; times?: number }
  | { type: 'cut' };

export interface PrintDocument {
  blocks: Block[];
}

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

// Reads chosen tables from a MySQL dump (mysqldump / WordPress backup plugins: one INSERT per line) without a
// database: each row becomes an object keyed by column name, every value a string or null.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

export type Row = Record<string, string | null>;

/** Parses the `(…),(…)` list of an INSERT, starting at `i`. MySQL escapes: backslash sequences and doubled quotes. */
export function parseValues(s: string, i = 0): (string | null)[][] {
  const rows: (string | null)[][] = [];
  const ESC: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', Z: '\x1a' };
  while (i < s.length) {
    while (i < s.length && ' ,\n\r\t'.includes(s[i]!)) i++;
    if (i >= s.length || s[i] === ';') break;
    if (s[i] !== '(') throw new Error(`Unexpected "${s.slice(i, i + 20)}" in an INSERT`);
    i++;
    const row: (string | null)[] = [];
    for (;;) {
      while (s[i] === ' ') i++;
      if (s[i] === "'") {
        i++;
        let buf = '';
        for (;;) {
          const c = s[i]!;
          if (c === '\\') {
            const n = s[i + 1]!;
            buf += ESC[n] ?? n;
            i += 2;
          } else if (c === "'") {
            if (s[i + 1] === "'") {
              buf += "'";
              i += 2;
            } else {
              i++;
              break;
            }
          } else {
            buf += c;
            i++;
          }
        }
        row.push(buf);
      } else {
        let j = i;
        while (s[j] !== ',' && s[j] !== ')') j++;
        const v = s.slice(i, j).trim();
        row.push(v === 'NULL' ? null : v);
        i = j;
      }
      while (s[i] === ' ') i++;
      if (s[i] === ',') {
        i++;
        continue;
      }
      if (s[i] === ')') {
        i++;
        break;
      }
    }
    rows.push(row);
  }
  return rows;
}

/**
 * The rows of each wanted table, by its name without the WordPress prefix (`wp_posts` → `posts`). Columns come from
 * the INSERT's column list, or else from the table's CREATE TABLE.
 */
export async function readTables(path: string, wanted: string[]): Promise<Record<string, Row[]>> {
  const out: Record<string, Row[]> = Object.fromEntries(wanted.map((t) => [t, []]));
  const columns: Record<string, string[]> = {};
  let creating: string | null = null;
  const lines = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  const short = (t: string) => wanted.find((w) => t === w || t.endsWith(`_${w}`)) ?? null;
  for await (const line of lines) {
    const create = /^CREATE TABLE `([^`]+)`/.exec(line);
    if (create) {
      creating = create[1]!;
      columns[creating] = [];
      continue;
    }
    if (creating) {
      const col = /^\s+`([^`]+)`/.exec(line);
      if (col) {
        columns[creating]!.push(col[1]!);
        continue;
      }
      if (!line.startsWith(' ')) creating = null;
    }
    const insert = /^INSERT INTO `([^`]+)`(?: \(([^)]*)\))? VALUES /.exec(line);
    if (!insert) continue;
    const name = short(insert[1]!);
    if (!name) continue;
    const cols = insert[2] ? insert[2].split(',').map((c) => c.trim().replace(/`/g, '')) : columns[insert[1]!];
    if (!cols?.length) throw new Error(`No columns known for ${insert[1]}`);
    for (const values of parseValues(line, insert[0].length)) out[name]!.push(Object.fromEntries(cols.map((c, k) => [c, values[k] ?? null])));
  }
  return out;
}

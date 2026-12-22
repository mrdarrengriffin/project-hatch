/**
 * D1 refuses a statement with more than 100 bound values. Long id lists and many-row inserts go in parts that stay
 * under it, leaving room for the query's other values (#48, A2).
 */
export const MAX_VALUES = 90;

export function chunk<T>(xs: T[], size = MAX_VALUES): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** Run a query once per part of the list and put the rows together. */
export async function inChunks<T, R>(xs: T[], run: (part: T[]) => Promise<R[]>, size = MAX_VALUES): Promise<R[]> {
  const out: R[] = [];
  for (const part of chunk(xs, size)) out.push(...(await run(part)));
  return out;
}

/**
 * Rows to insert in one statement: each row sends a value per column given, plus those filled in by default
 * functions (an id, a time), counted generously.
 */
export function insertParts<T extends object>(rows: T[]): T[][] {
  if (!rows.length) return [];
  const perRow = Object.keys(rows[0]!).length + 3;
  return chunk(rows, Math.max(1, Math.floor(MAX_VALUES / perRow)));
}

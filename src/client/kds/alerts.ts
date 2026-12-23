import { alertTitle } from '~/modules/notifications/rules';

/** A device problem as the kitchen display gets it (#45). Times are epoch ms. */
export interface KitchenAlert {
  id: string;
  device: string;
  name: string;
  level: 'bad' | 'warn';
  what: string;
  detail: string;
  startedAt: number;
  endedAt: number | null;
  /** It ended because the device works again. */
  fixed: boolean;
  times: number;
  seen: boolean;
}

export interface Toast {
  id: string;
  device: string;
  level: 'bad' | 'warn' | 'ok';
  title: string;
  text: string;
  /** Set when it goes on screen. */
  from: number;
  ms: number;
}

export const TOAST_MS = 10_000;
export const FIXED_MS = 5_000;

/**
 * What to pop up, given what this screen knew before. A new problem, or one that's now fixed. A device dropping in and
 * out pops up once: after that the bell and the list say so, without interrupting anyone again.
 */
export function newToasts(before: ReadonlyMap<string, KitchenAlert>, now: KitchenAlert[]): Toast[] {
  const out: Toast[] = [];
  for (const a of now) {
    const was = before.get(a.id);
    const base = { id: a.id, device: a.device, from: 0 };
    if (!was && !a.endedAt) out.push({ ...base, level: a.level, title: alertTitle({ deviceName: a.name, what: a.what }), text: a.detail, ms: TOAST_MS });
    else if (was && !was.endedAt && a.endedAt && a.fixed && a.times === 1) out.push({ ...base, level: 'ok', title: a.level === 'bad' ? `${a.name} is working again` : `${a.name} is fine now`, text: '', ms: FIXED_MS });
  }
  return out.reverse();
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const CARD = { width: 290, height: 84, gap: 8 };

/**
 * The tallest space under a column of tickets, so a toast never sits on one: where, and how many fit (up to three).
 * Null when no column has room for even one. `x` and `bottom` are in the same coordinates as the boxes.
 */
export function toastGap(board: Box, tickets: Box[]): { x: number; bottom: number; fits: number } | null {
  const pad = 6;
  const floor = board.bottom - pad;
  const columns = new Map<number, number>();
  for (const t of tickets) {
    // Only what's on screen: the board scrolls.
    if (t.left < board.left || t.right > board.right + 1) continue;
    columns.set(t.left, Math.max(columns.get(t.left) ?? 0, t.bottom));
  }
  // The empty space after the last column, if a card fits there.
  const next = Math.max(board.left + pad, ...tickets.map((t) => t.right + 12));
  if (next + CARD.width <= board.right) columns.set(next, board.top);
  const [best] = [...columns].sort((a, b) => a[1] - b[1] || b[0] - a[0]);
  if (!best) return null;
  const fits = Math.min(3, Math.floor((floor - best[1]) / (CARD.height + CARD.gap)));
  return fits > 0 ? { x: Math.min(best[0], board.right - CARD.width - pad), bottom: floor, fits } : null;
}

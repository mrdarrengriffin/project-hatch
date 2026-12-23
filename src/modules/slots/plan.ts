/**
 * The rules for order time slots (#58, D85, `docs/time-slots.md`), with no database: which times an order can have, and
 * which slots its food uses. The same rules serve the phone's picker, the booking, the kitchen and Settings' "What this
 * means". Times are UTC milliseconds; a slot is known by when it starts.
 */

/** How slots fill, the owner's choice: see "How slots fill" in the spec. */
export const FILL_WAYS = ['share', 'reserve', 'one', 'orders'] as const;
export type FillWay = (typeof FILL_WAYS)[number];

export interface SlotRules {
  fill: FillWay;
  lengthMinutes: number;
  /** Portions each slot takes, or orders when `fill` is `orders`. */
  limit: number;
  /** The most slots one order can use (`share` and `reserve` only). */
  maxSlots: number;
}

export interface SlotState {
  /** Every slot that day, in order. */
  starts: readonly number[];
  /** Portions (or orders) already booked, by slot. */
  used: ReadonlyMap<number, number>;
  /** Slots staff changed: a different limit, or 0 for closed. */
  limits?: ReadonlyMap<number, number>;
  /** Nothing before this can be cooked for: now plus the minimum notice. */
  earliest: number;
}

export interface SlotPart {
  start: number;
  portions: number;
}

const MINUTE = 60_000;
const lengthMs = (rules: SlotRules) => rules.lengthMinutes * MINUTE;
const limitAt = (rules: SlotRules, state: SlotState, start: number) => state.limits?.get(start) ?? rules.limit;
const usedAt = (state: SlotState, start: number) => state.used.get(start) ?? 0;
const freeAt = (rules: SlotRules, state: SlotState, start: number) => Math.max(0, limitAt(rules, state, start) - usedAt(state, start));

/** The collection times within one opening: the first a slot after opening (time to cook), the last before closing. */
export function slotStarts(opening: { opens: number; closes: number }, lengthMinutes: number): number[] {
  const out: number[] = [];
  for (let t = opening.opens + lengthMinutes * MINUTE; t < opening.closes; t += lengthMinutes * MINUTE) out.push(t);
  return out;
}

/**
 * The slots an order's food would use for collection at `start`, or null when it can't have that time. An order that
 * needs no cooking (only drinks) uses none, so its list is empty. What doesn't fit is cooked in the slots before.
 */
export function planOrder(rules: SlotRules, state: SlotState, start: number, portions: number): SlotPart[] | null {
  const usable = (s: number) => s >= state.earliest && state.starts.includes(s) && limitAt(rules, state, s) > 0;
  if (!usable(start)) return null;
  if (rules.fill === 'orders') return freeAt(rules, state, start) >= 1 ? [{ start, portions: 1 }] : null;
  if (portions <= 0) return [];

  const own = freeAt(rules, state, start);
  if (own >= portions) return [{ start, portions }];
  if (rules.fill === 'one') return null;
  // Reserve: only an order bigger than a whole slot spreads, and every slot it uses must be empty.
  if (rules.fill === 'reserve' && portions <= limitAt(rules, state, start)) return null;

  const parts: SlotPart[] = [];
  let left = portions;
  for (let i = 0; i < rules.maxSlots && left > 0; i++) {
    const s = start - i * lengthMs(rules);
    if (rules.fill === 'reserve') {
      if (!usable(s) || usedAt(state, s) > 0) return null;
      const whole = limitAt(rules, state, s);
      parts.push({ start: s, portions: whole });
      left -= whole;
    } else {
      // A gap (before opening, or too soon) ends it; a slot staff closed, or a full one, is passed over.
      if (s < state.earliest || !state.starts.includes(s)) break;
      const take = Math.min(left, freeAt(rules, state, s));
      if (take > 0) parts.push({ start: s, portions: take });
      left -= take;
    }
  }
  return left > 0 ? null : parts;
}

/** Every time an order of this size can have, soonest first. */
export const timesFor = (rules: SlotRules, state: SlotState, portions: number): number[] =>
  state.starts.filter((s) => planOrder(rules, state, s, portions) !== null);

/** The most portions one order can have, however empty the day is. Infinity when orders are counted instead. */
export function biggestOrder(rules: SlotRules): number {
  if (rules.fill === 'orders') return Infinity;
  return rules.fill === 'one' ? rules.limit : rules.limit * rules.maxSlots;
}

/**
 * Where a kiosk order (or one staff ring in) goes: the first free space from now on. It's never refused: what fits
 * nowhere goes over the limit in the next slot. Booked orders stay where they are.
 */
export function planWalkUp(rules: SlotRules, state: SlotState, now: number, portions: number): SlotPart[] {
  const open = state.starts.filter((s) => s > now && limitAt(rules, state, s) > 0);
  let left = rules.fill === 'orders' ? 1 : portions;
  if (!open.length || left <= 0) return [];
  const parts: SlotPart[] = [];
  for (const start of open) {
    const take = Math.min(left, freeAt(rules, state, start));
    if (take > 0) parts.push({ start, portions: take });
    left -= take;
    if (left <= 0) return parts;
  }
  const first = parts.find((p) => p.start === open[0]);
  if (first) first.portions += left;
  else parts.unshift({ start: open[0]!, portions: left });
  return parts;
}

/** Booked for later: not in the kitchen's queue yet. Nothing has to run for it to join; its time just comes. */
export const isUpcoming = (o: { queueAt: Date | null }, now = Date.now()) => !!o.queueAt && o.queueAt.getTime() > now;

/** When a booked order joins the kitchen's queue: one slot before the first slot its food uses. */
export function queueAt(rules: SlotRules, start: number, parts: readonly SlotPart[]): number {
  return Math.min(start, ...parts.map((p) => p.start)) - lengthMs(rules);
}

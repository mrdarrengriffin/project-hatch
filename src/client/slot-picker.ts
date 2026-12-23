import { slotClock, slotLabel } from '~/modules/slots/label';
import { biggestOrder, planOrder, timesFor, type SlotRules, type SlotState } from '~/modules/slots/plan';

/** Today's collection times as the menu page sends them (#58). */
export interface PhoneSlots {
  rules: SlotRules;
  showAs: 'window' | 'time';
  showLow: boolean;
  starts: number[];
  used: [number, number][];
  limits: [number, number][];
  earliest: number;
  noticeMs: number;
  /** The server's clock when it answered: a phone's own can be wrong. */
  now: number;
  place: string | null;
  /** Portions by dish, where it isn't 1. */
  portions: Record<string, number>;
}

/**
 * The customer's collection time: the soonest until they choose, then what they chose. It never moves by itself: when
 * their time goes, or the order outgrows it, they're told and offered the nearest. The server decides at checkout.
 */
export class SlotPicker {
  private picked: number | null = null;
  private gone: { start: number; taken: boolean } | null = null;
  private readAt = performance.now();
  constructor(
    private data: PhoneSlots,
    private lines: () => readonly { itemId: string; quantity: number }[],
  ) {}

  update(data: PhoneSlots) {
    this.data = data;
    this.readAt = performance.now();
  }

  get place() {
    return this.data.place;
  }
  private get portions() {
    return this.lines().reduce((n, l) => n + (this.data.portions[l.itemId] ?? 1) * l.quantity, 0);
  }
  private get state(): SlotState {
    const now = this.data.now + (performance.now() - this.readAt);
    return { starts: this.data.starts, used: new Map(this.data.used), limits: new Map(this.data.limits), earliest: Math.max(this.data.earliest, now + this.data.noticeMs) };
  }

  /** Bigger than any time can take, however quiet the day. */
  get tooBig() {
    return this.portions > biggestOrder(this.data.rules);
  }
  get times() {
    return timesFor(this.data.rules, this.state, this.portions);
  }
  /** The time the order will ask for, or null when they must choose again (or nothing fits). */
  get start(): number | null {
    const times = this.times;
    if (this.picked !== null && !times.includes(this.picked)) {
      this.gone = { start: this.picked, taken: false };
      this.picked = null;
    }
    if (this.gone) return null;
    return this.picked ?? times[0] ?? null;
  }
  get isSoonest() {
    return this.start !== null && this.start === this.times[0];
  }
  /** The time they lost and the nearest three to it, in order. */
  get lost(): { start: number; taken: boolean; near: number[] } | null {
    if (this.start !== null || !this.gone) return null;
    const { start, taken } = this.gone;
    const near = [...this.times].sort((a, b) => Math.abs(a - start) - Math.abs(b - start)).slice(0, 3).sort((a, b) => a - b);
    return { start, taken, near };
  }

  choose(start: number) {
    this.picked = start;
    this.gone = null;
  }
  /** The server said this one has just gone. */
  taken(start: number) {
    this.picked = null;
    this.gone = { start, taken: true };
  }
  reset() {
    this.picked = this.gone = null;
  }

  label = (start: number) => slotLabel(start, this.data.showAs, this.data.rules.lengthMinutes);
  clock = slotClock;

  /** Every time still to come, by the hour, with why one can't be had. */
  get hours(): { hour: string; times: { start: number; ok: boolean; note: string }[] }[] {
    const { rules } = this.data, state = this.state, portions = this.portions, out = new Map<string, { start: number; ok: boolean; note: string }[]>();
    const empty: SlotState = { ...state, used: new Map() };
    for (const start of state.starts) {
      if (start < state.earliest) continue;
      const limit = state.limits?.get(start) ?? rules.limit;
      if (limit <= 0) continue; // staff closed it
      const ok = planOrder(rules, state, start, portions) !== null;
      const free = limit - (state.used.get(start) ?? 0);
      const note = !ok ? (planOrder(rules, empty, start, portions) ? 'Full' : 'Too soon') : this.data.showLow && free > 0 && free <= limit / 4 ? 'Nearly full' : '';
      const h = Number(slotClock(start).slice(0, 2)), hour = `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
      out.set(hour, [...(out.get(hour) ?? []), { start, ok, note }]);
    }
    return [...out].map(([hour, times]) => ({ hour, times }));
  }
}

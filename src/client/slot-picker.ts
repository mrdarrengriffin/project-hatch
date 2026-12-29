import { slotClock, slotDay, slotLabel } from '~/modules/slots/label';
import { biggestOrder, planOrder, timesFor, type SlotRules, type SlotState } from '~/modules/slots/plan';

/** One day's times at one place. */
export interface PhoneDay {
  /** "Today", "Tomorrow" or "Fri 2 Jan". */
  name: string;
  /** Not today: the time is always shown with its day. */
  later: boolean;
  place: string | null;
  starts: number[];
  used: [number, number][];
  limits: [number, number][];
  earliest: number;
}

/** The collection times as the menu page sends them (#58), soonest day first. */
export interface PhoneSlots {
  rules: SlotRules;
  showAs: 'window' | 'time';
  showLow: boolean;
  /** Ask for a phone number on an order for a later day. */
  askPhone: boolean;
  days: PhoneDay[];
  noticeMs: number;
  /** The server's clock when it answered: a phone's own can be wrong. */
  now: number;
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

  get days(): readonly PhoneDay[] {
    return this.data.days;
  }
  /** The day a time belongs to; the first when it's none's. */
  dayOf(start: number | null): PhoneDay | undefined {
    return this.data.days.find((d) => start !== null && d.starts.includes(start)) ?? this.data.days[0];
  }
  /** The order is for a later day, and the owner wants a phone number for those. */
  get asksPhone() {
    const start = this.start;
    return this.data.askPhone && start !== null && !!this.dayOf(start)?.later;
  }
  private get portions() {
    return this.lines().reduce((n, l) => n + (this.data.portions[l.itemId] ?? 1) * l.quantity, 0);
  }
  private stateOf(day: PhoneDay): SlotState {
    const now = this.data.now + (performance.now() - this.readAt);
    return { starts: day.starts, used: new Map(day.used), limits: new Map(day.limits), earliest: Math.max(day.earliest, now + this.data.noticeMs) };
  }

  /** Bigger than any time can take, however quiet the day. */
  get tooBig() {
    return this.portions > biggestOrder(this.data.rules);
  }
  get times() {
    return this.data.days.flatMap((d) => timesFor(this.data.rules, this.stateOf(d), this.portions));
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
  /** The time they lost and the nearest three to it, in order: that day's, or any day's when it has none. */
  get lost(): { start: number; taken: boolean; near: number[] } | null {
    if (this.start !== null || !this.gone) return null;
    const { start, taken } = this.gone;
    const all = this.times, day = this.data.days.find((d) => d.starts.includes(start)) ?? this.data.days[0];
    const same = all.filter((t) => day?.starts.includes(t));
    const near = [...(same.length ? same : all)].sort((a, b) => Math.abs(a - start) - Math.abs(b - start)).slice(0, 3).sort((a, b) => a - b);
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
  /** With its day, when that isn't today: "Fri 2 Jan, 18:15 – 18:30". */
  when = (start: number) => `${this.day(start)}${this.label(start)}`;
  /** The same as a clock time: "Fri 2 Jan, 18:15". */
  short = (start: number) => `${this.day(start)}${slotClock(start)}`;
  private day = (start: number) => (this.dayOf(start)?.later ? `${slotDay(start)}, ` : '');
  clock = slotClock;

  /** A day's times still to come, by the hour, with why one can't be had. */
  hours(day: PhoneDay): { hour: string; times: { start: number; ok: boolean; note: string }[] }[] {
    const { rules } = this.data, state = this.stateOf(day), portions = this.portions, out = new Map<string, { start: number; ok: boolean; note: string }[]>();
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

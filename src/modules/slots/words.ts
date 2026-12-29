import { londonHour } from '~/server/time';
import { slotClock, slotLabel, slotWhen } from './label';
import type { SlotOffer } from './offer';
import { timesFor } from './plan';

/**
 * The top of the phone's menu with time slots on (#58, design A): the earliest collection as part of the line, and a
 * banner only when times are low or gone. In English; the page's script translates it.
 */
export interface SlotNotice {
  status: string;
  tone: 'open' | 'soon' | 'closed';
  /** The soonest time with room, as the owner shows times. Left out when the banner says it. */
  earliest: string | null;
  banner: { kind: 'low' | 'off'; title: string; text: string } | null;
}

/** Say how many are left from here down. */
export const LOW_TIMES = 5;

export function slotNotice(o: Pick<SlotOffer, 'settings' | 'rules' | 'state' | 'opensAt'>, trading: boolean, now: number, later: { next: number | null; paused: boolean } = { next: null, paused: false }): SlotNotice {
  const left = timesFor(o.rules, o.state, 1);
  const still = trading ? 'You can still order at the hatch.' : '';
  if (!left.length) {
    // Times to come that are all taken, or none to come at all.
    const full = o.state.starts.some((s) => s >= o.state.earliest);
    const today = londonHour(now) >= 17 ? 'this evening' : 'today';
    // Nothing today, but a later day can be booked: say when, and that they can order now.
    if (later.next !== null) {
      const title = full ? `Fully booked for ${today}` : trading || later.paused ? 'No collection times left today' : 'We’re closed right now';
      const status = later.paused ? 'Paused' : trading ? 'Open' : 'Closed';
      return { status, tone: trading ? 'open' : 'closed', earliest: slotWhen(later.next, o.settings.showAs, o.rules.lengthMinutes, now), banner: { kind: 'off', title, text: trading ? 'Order for another day, or at the hatch.' : 'You can order now for another day.' } };
    }
    if (full) return { status: trading ? 'Open' : 'Fully booked', tone: trading ? 'open' : 'closed', earliest: null, banner: { kind: 'off', title: `Fully booked for ${today}`, text: still } };
    if (trading) return { status: 'Open', tone: 'open', earliest: null, banner: { kind: 'off', title: 'No collection times left today', text: still } };
    return { status: 'Closed', tone: 'closed', earliest: null, banner: { kind: 'off', title: 'We’re closed right now', text: 'Try again when we’re next open.' } };
  }
  const first = slotLabel(left[0]!, o.settings.showAs, o.rules.lengthMinutes);
  const head = o.opensAt && !trading ? ({ status: `Opens at ${slotClock(o.opensAt)}`, tone: 'soon' } as const) : ({ status: 'Open', tone: 'open' } as const);
  if (!o.settings.showLow || left.length > LOW_TIMES) return { ...head, earliest: first, banner: null };
  const when = londonHour(left[0]!) >= 17 ? 'this evening' : 'today';
  const title = left.length === 1 ? `Only 1 collection time left ${when}` : `Only ${left.length} collection times left ${when}`;
  return { ...head, earliest: null, banner: { kind: 'low', title, text: left.length === 1 ? `It’s ${first}.` : `The earliest is ${first}.` } };
}

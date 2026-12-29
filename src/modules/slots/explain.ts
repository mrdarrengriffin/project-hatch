import { biggestOrder, planOrder, queueAt, slotStarts, timesFor } from './plan';
import { noticeMinutes, rulesFrom, type SlotSettings } from './settings';

/**
 * Settings' "What this means" (#58): the numbers in plain words, worked out by the same rules as real orders, so the two
 * can't disagree. Used in the browser as the owner types. `*stars*` mark what's shown in bold.
 */

export interface ExplainDish {
  name: string;
  portions: number;
}
export interface Explained {
  lines: string[];
  warnings: string[];
}

const MINUTE = 60_000;
// An empty evening, 17:00 to 23:00, seen from 17:40. Any day would do: only the clock is shown.
const at = (h: number, m = 0) => (h * 60 + m) * MINUTE;
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export function explainSlots(s: SlotSettings, maxItems: number, dishes: readonly ExplainDish[]): Explained {
  if (!s.enabled) return { lines: ['Phone orders go straight to the kitchen, without a time.'], warnings: [] };
  const rules = rulesFrom(s), length = rules.lengthMinutes, orders = rules.fill === 'orders', most = biggestOrder(rules);
  const state = { starts: slotStarts({ opens: at(17), closes: at(23) }, length), used: new Map<number, number>(), earliest: at(17, 40) + noticeMinutes(s) * MINUTE };
  const shown = (t: number) => (s.showAs === 'window' ? `${clock(t)} – ${clock(t + length * MINUTE)}` : clock(t));
  const first = (portions: number) => timesFor(rules, state, portions)[0];

  const lines = [
    `You’ll take up to *${many(rules.limit, orders ? 'order' : 'dish', orders ? 'orders' : 'dishes')} every ${length === 60 ? 'hour' : `${length} minutes`}*${length === 60 ? '' : `, about ${Math.round((rules.limit * 60) / length)} an hour`}.`,
  ];
  if (orders) lines.push('A big order counts the same as a small one, so use “Maximum items per order” to stop surprises.');
  else {
    if (rules.fill === 'reserve') lines.push(`An order counts as *big* when it’s over ${many(rules.limit, 'portion')}.`);
    else if (most > rules.limit) lines.push(`An order counts as *big* when it doesn’t fit in its slot. One over ${many(rules.limit, 'portion')} always is.`);
    lines.push(`The most food in one order is *${many(most, 'portion')}*.`);
  }

  const small = first(1), big = !orders && most > rules.limit ? first(rules.limit + 1) : undefined;
  if (small !== undefined) lines.push(`At 17:40 on a quiet evening, someone ordering 1 dish could collect at *${shown(small)}*${big === undefined ? '' : `, and ${rules.limit + 1} dishes at *${shown(big)}*`}.`);

  // Their slowest dish, an ordinary one and a drink, so the portions they've set can be seen adding up.
  if (!orders && dishes.length) {
    const slow = dishes.reduce((a, b) => (b.portions > a.portions ? b : a));
    const none = dishes.find((d) => d.portions === 0);
    const usual = dishes.find((d) => d !== slow && d !== none && d.portions > 0);
    const example = [slow, usual, none].filter((d) => d !== undefined).filter((d, i, all) => all.indexOf(d) === i);
    const names = example.map((d) => `1 ${d.name}`);
    const total = example.reduce((n, d) => n + d.portions, 0);
    lines.push(`${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} is *${many(total, 'portion')}*.`);
  }

  const seven = at(20);
  if (s.cancelUntil === 'never') lines.push('Customers can’t cancel. The page tells them to ask at the hatch.');
  else {
    const until = s.cancelUntil === 'start' ? queueAt(rules, seven, planOrder(rules, state, seven, 1) ?? []) : seven - Number(s.cancelUntil) * MINUTE;
    lines.push(`An order for 20:00 can be cancelled until *${clock(until)}*, or sooner if you start it early${orders || most <= rules.limit ? '' : ' or it’s a big one'}.`);
  }

  if (s.daysAhead !== '0') {
    const far = s.daysAhead === '1' ? 'today or tomorrow' : `up to ${s.daysAhead === '7' ? 'a week' : 'two weeks'} ahead`;
    lines.push(`Customers can order *${far}*, from your opening hours, and pay when they collect. ${s.askPhone ? 'You’ll have a phone number for each order on a later day.' : 'You won’t have a phone number if you need to cancel.'}`);
  }

  const warnings: string[] = [];
  if (!orders && maxItems > most) warnings.push(`You allow ${maxItems} items in one order, but only ${many(most, 'portion')} fit. A bigger order will be sent to the hatch.`);
  if (!orders && dishes.length && dishes.every((d) => d.portions === 1)) warnings.push('Every dish counts as 1, drinks too. Set drinks and sauces to 0 below, so they don’t use up your slots.');
  const never = orders ? [] : dishes.filter((d) => d.portions > most);
  if (never.length) warnings.push(`${never[0]!.name} is ${never[0]!.portions} portions, so it can never be ordered on a phone. The most is ${most}.`);
  if (small === undefined) warnings.push('With these settings there are no times to offer.');
  return { lines, warnings };
}
